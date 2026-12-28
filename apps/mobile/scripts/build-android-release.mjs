// Builds a standalone release APK (arm64-v8a + x86_64), or the prod App Bundle for Google Play. Reproduces the per-command workarounds
// from apps/mobile/README.md without touching global settings: everything is set on the child
// processes only.
//
//   npm run build:android:release              dev: karyavali-dev, debug-keystore signed
//   npm run build:android:release -- --clean   dev, and remake android/ in any case
//   npm run build:android:prod                 prod: karyavali-prod, signed with the upload key
//   npm run build:android:prod -- --phone      phones only (arm64, compressed libraries): under 30 MB
//   npm run build:android:prod:aab             prod App Bundle for Google Play (armeabi-v7a,
//                                              arm64-v8a, x86_64), signed with the upload key
//
// Prod reads the upload key from a properties file outside the repository
// (KARYAVALI_SIGNING_PROPERTIES, default ~/.karyavali/release-signing.properties) and always runs
// prebuild --clean, so android/ never mixes dev and prod Firebase files; --no-prebuild is refused.
// Dev keeps android/ when nothing the clean step depends on has changed (android-prebuild.mjs).
//
// The finished file is opened and checked (check-android-app.mjs): the build fails when it points to
// the wrong Firebase project or web address.
//
// Results of earlier local builds are reused through build-cache.mjs (Gradle build cache, ccache).
// KARYAVALI_BUILD_CACHE=off builds without them.
//
// Output: android/app/build/outputs/apk/release/app-release.apk (prod also copies it to
// build/karyavali-prod-<version>.apk, or -phone.apk). --aab: android/app/build/outputs/bundle/
// release/app-release.aab, copied to build/karyavali-prod-<version>.aab (.ai/process/play-store.md).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { decidePrebuild, forgetPrebuild, savePrebuild } from './android-prebuild.mjs';
import { buildCache } from './build-cache.mjs';
import { checkAndroidApp } from './check-android-app.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const androidDir = path.join(root, 'android');
const isWindows = process.platform === 'win32';
const args = new Set(process.argv.slice(2));
const isPhone = args.has('--phone');
const isBundle = args.has('--aab');
// Play delivers one ABI per device from the bundle, so it also carries 32-bit ARM for older phones.
const ARCHS = isBundle
  ? 'armeabi-v7a,arm64-v8a,x86_64'
  : isPhone
    ? 'arm64-v8a'
    : 'arm64-v8a,x86_64';

function log(message) {
  console.log(`[build-android-release] ${message}`);
}

function run(command, commandArgs, options) {
  log(`$ ${command} ${commandArgs.join(' ')}`);
  const result = spawnSync(command, commandArgs, {
    stdio: 'inherit',
    shell: isWindows,
    ...options,
  });
  if (result.status !== 0) {
    log(`failed with exit code ${result.status ?? result.signal}`);
    process.exit(result.status ?? 1);
  }
}

const isProd = args.has('--prod');
if (isBundle && (!isProd || isPhone)) {
  log('--aab builds the prod bundle for Google Play: use it with --prod and without --phone.');
  process.exit(1);
}
const env = { ...process.env, APP_ENV: isProd ? 'prod' : 'dev', CI: '1' };
if (process.env.APP_ENV && process.env.APP_ENV !== env.APP_ENV) {
  log(
    `APP_ENV=${process.env.APP_ENV} conflicts with the flags; use --prod for prod, nothing for dev.`,
  );
  process.exit(1);
}
if (isProd && args.has('--no-prebuild')) {
  log('--no-prebuild is not allowed for prod: a prod build always remakes android/.');
  process.exit(1);
}

// Upload key (prod only): KEY=value lines, never printed.
const SIGNING_KEYS = [
  'KARYAVALI_UPLOAD_STORE_FILE',
  'KARYAVALI_UPLOAD_KEY_ALIAS',
  'KARYAVALI_UPLOAD_STORE_PASSWORD',
  'KARYAVALI_UPLOAD_KEY_PASSWORD',
];
for (const key of SIGNING_KEYS) delete env[key];
if (isProd) {
  const propsFile =
    process.env.KARYAVALI_SIGNING_PROPERTIES ||
    path.join(os.homedir(), '.karyavali', 'release-signing.properties');
  if (!existsSync(propsFile)) {
    log(`Upload key properties not found: ${propsFile}. See apps/mobile/README.md (Prod builds).`);
    process.exit(1);
  }
  for (const line of readFileSync(propsFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && SIGNING_KEYS.includes(match[1])) env[match[1]] = match[2];
  }
  const missing = SIGNING_KEYS.filter((key) => !env[key]);
  if (missing.length) {
    log(`Missing in ${propsFile}: ${missing.join(', ')}`);
    process.exit(1);
  }
  if (!existsSync(env.KARYAVALI_UPLOAD_STORE_FILE)) {
    log(`Keystore not found: ${env.KARYAVALI_UPLOAD_STORE_FILE}`);
    process.exit(1);
  }
  log(`Signing with the upload key from ${propsFile}`);
}

// Android SDK: keep a configured one, else the default per-user location.
if (!env.ANDROID_HOME) {
  const sdk = isWindows
    ? path.join(env.LOCALAPPDATA ?? '', 'Android', 'Sdk')
    : path.join(
        env.HOME ?? '',
        process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk',
      );
  if (existsSync(sdk)) env.ANDROID_HOME = sdk;
}
if (!env.ANDROID_HOME) {
  log('ANDROID_HOME is not set and no SDK was found in the default location.');
  process.exit(1);
}
log(`ANDROID_HOME=${env.ANDROID_HOME}`);

// Windows: the SDK's CMake 3.22 ninja fails on reanimated's long paths; Visual Studio's works.
let vsCmakeDir = null;
if (isWindows) {
  const editions = ['Community', 'Professional', 'Enterprise', 'BuildTools'];
  const versions = ['18', '2022'];
  for (const version of versions) {
    for (const edition of editions) {
      const dir = `C:/Program Files/Microsoft Visual Studio/${version}/${edition}/Common7/IDE/CommonExtensions/Microsoft/CMake`;
      if (existsSync(dir)) {
        vsCmakeDir = dir;
        break;
      }
    }
    if (vsCmakeDir) break;
  }
  if (vsCmakeDir) {
    env.PATH = `${path.join(vsCmakeDir, 'Ninja')}${path.delimiter}${env.PATH ?? env.Path ?? ''}`;
    delete env.Path;
    log(`Using Visual Studio CMake/Ninja from ${vsCmakeDir}`);
    // Visual Studio 18 ships CMake 4, which refuses cmake_minimum_required below 3.5 (expo-updates'
    // CMakeLists.txt asks for less); this lets it configure as the SDK's CMake 3.22 did.
    env.CMAKE_POLICY_VERSION_MINIMUM ??= '3.5';
  } else {
    log('Visual Studio CMake not found; using the SDK CMake (may fail on long paths).');
  }
}

if (args.has('--no-prebuild'))
  log('--no-prebuild is no longer needed: android/ is kept when nothing changed.');
const prebuild = decidePrebuild({ root, env, forceClean: args.has('--clean') });
if (prebuild.keep) {
  log(`Keeping android/: ${prebuild.reason}.`);
} else {
  log(`Remaking android/ (prebuild --clean): ${prebuild.reason}.`);
  forgetPrebuild(root);
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], {
    cwd: root,
    env,
  });
  savePrebuild({ root, inputs: prebuild.inputs, log });
}

// local.properties: SDK path and (Windows) Visual Studio CMake.
const localProps = [`sdk.dir=${env.ANDROID_HOME.replace(/\\/g, '/')}`];
if (vsCmakeDir) localProps.push(`cmake.dir=${vsCmakeDir}/CMake`);
writeFileSync(path.join(androidDir, 'local.properties'), `${localProps.join('\n')}\n`);

// The JDK fails with "Unable to establish loopback connection" under the 8.3 temp path.
const jtmp = path.join(androidDir, '.jtmp');
mkdirSync(jtmp, { recursive: true });
env.JAVA_TOOL_OPTIONS = [env.JAVA_TOOL_OPTIONS, `-Djdk.net.unixdomain.tmpdir=${jtmp}`]
  .filter(Boolean)
  .join(' ');

// Metaspace: the config plugin writes gradle.properties; pass it on the command line too in case
// android/ was generated before the plugin existed.
const jvmArgs = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';
const gradleProps = readFileSync(path.join(androidDir, 'gradle.properties'), 'utf8');
if (!gradleProps.includes('MaxMetaspaceSize=1024m'))
  log('gradle.properties lacks the jvmargs; passing them explicitly.');

const cache = buildCache({ repoRoot: path.resolve(root, '..', '..'), env, log });
Object.assign(env, cache.env);

// Absolute path: cmd may not search the current directory (NoDefaultCurrentDirectoryInExePath).
const freshScript = path.join(here, 'always-fresh.init.gradle');
const gradlew = isWindows ? `"${path.join(androidDir, 'gradlew.bat')}"` : './gradlew';
run(
  gradlew,
  [
    isBundle ? 'bundleRelease' : 'assembleRelease',
    // Own short-lived daemon: never stop shared daemons (other projects build in parallel).
    '--no-daemon',
    `-PreactNativeArchitectures=${ARCHS}`,
    ...(isPhone ? ['-Pexpo.useLegacyPackaging=true'] : []),
    ...['--init-script', freshScript, ...cache.gradleArgs].map((arg) =>
      isWindows ? `"${arg}"` : arg,
    ),
    // Extra arguments for this build only, separated by spaces (time-android-build.mjs).
    ...(process.env.KARYAVALI_GRADLE_ARGS?.split(' ').filter(Boolean) ?? []),
    isWindows ? `"-Dorg.gradle.jvmargs=${jvmArgs}"` : `-Dorg.gradle.jvmargs=${jvmArgs}`,
  ],
  {
    cwd: androidDir,
    env,
  },
);
cache.report();

const output = isBundle
  ? path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
  : path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(output)) {
  log(`Build finished but ${output} is missing.`);
  process.exit(1);
}
const problems = checkAndroidApp(output, env.APP_ENV);
if (problems.length) {
  log(`WRONG APP, do not use ${output}. It should be a ${env.APP_ENV} app, but:`);
  for (const problem of problems) log(`  - ${problem}`);
  process.exit(1);
}
log(`Checked: Firebase project, web address, update channel and name are ${env.APP_ENV}.`);
if (isProd) {
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const outDir = path.join(root, 'build');
  mkdirSync(outDir, { recursive: true });
  const ext = isBundle ? 'aab' : 'apk';
  const named = path.join(outDir, `karyavali-prod-${version}${isPhone ? '-phone' : ''}.${ext}`);
  copyFileSync(output, named);
  log(`${isBundle ? 'App Bundle' : 'APK'} (${ARCHS}, upload-key signed, prod): ${named}`);
} else {
  log(`APK (${ARCHS}, debug-keystore signed, dev): ${output}`);
}
