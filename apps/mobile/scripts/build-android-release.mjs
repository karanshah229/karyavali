// Builds a standalone release APK (arm64-v8a + x86_64) for the dev Firebase project, signed with
// the debug keystore. Reproduces the per-command workarounds from apps/mobile/README.md without
// touching global settings: everything is set on the child processes only.
//
//   npm run build:android:release              prebuild --clean, then assembleRelease
//   npm run build:android:release -- --no-prebuild   reuse the existing android/ folder
//
// Output: android/app/build/outputs/apk/release/app-release.apk
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = path.join(root, 'android');
const isWindows = process.platform === 'win32';
const args = new Set(process.argv.slice(2));
const ARCHS = 'arm64-v8a,x86_64';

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

const env = { ...process.env, APP_ENV: process.env.APP_ENV || 'dev', CI: '1' };
if (env.APP_ENV !== 'dev') {
  log('This script builds against dev only (debug-keystore signing). Unset APP_ENV.');
  process.exit(1);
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
  } else {
    log('Visual Studio CMake not found; using the SDK CMake (may fail on long paths).');
  }
}

if (!args.has('--no-prebuild')) {
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], {
    cwd: root,
    env,
  });
}
if (!existsSync(androidDir)) {
  log('android/ is missing; run without --no-prebuild.');
  process.exit(1);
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

// Absolute path: cmd may not search the current directory (NoDefaultCurrentDirectoryInExePath).
const gradlew = isWindows ? `"${path.join(androidDir, 'gradlew.bat')}"` : './gradlew';
run(
  gradlew,
  [
    'assembleRelease',
    // Own short-lived daemon: never stop shared daemons (other projects build in parallel).
    '--no-daemon',
    `-PreactNativeArchitectures=${ARCHS}`,
    isWindows ? `"-Dorg.gradle.jvmargs=${jvmArgs}"` : `-Dorg.gradle.jvmargs=${jvmArgs}`,
  ],
  {
    cwd: androidDir,
    env,
  },
);

const apk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(apk)) {
  log(`Build finished but ${apk} is missing.`);
  process.exit(1);
}
log(`APK (${ARCHS}, debug-keystore signed, dev): ${apk}`);
