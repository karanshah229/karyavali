// Decides whether a local Android build may keep the generated android/ folder instead of running
// `expo prebuild --clean` (KD-69). Only dev builds may. The folder is kept when everything the clean
// step depends on is the same as when the folder was made, and nobody changed the folder since;
// anything missing, different or unreadable means a full clean step.
//
// The record lives in android/ itself, so whatever deletes or remakes the folder deletes it too.
// It holds hashes only. Known gap: files changed by hand inside node_modules are not noticed.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const RECORD = '.karyavali-prebuild.json';

/** What a build itself writes into android/. */
const BUILD_OUTPUT = new Set([
  '.gradle',
  '.jtmp',
  '.kotlin',
  'app/.cxx',
  'app/build',
  'build',
  'local.properties',
  RECORD,
]);

/** Environment variables app.config.ts, Expo and the config plugins read. */
const ENV_NAMES = /^(APP_ENV|NODE_ENV|EAS_.*|EXPO_.*|GOOGLE_SERVICE.*)$/;

const sha = (data) => createHash('sha256').update(data).digest('hex');

/** `path hash` of every file below `dir`, sorted. Throws on links and other special files. */
function listFiles(dir, skip = () => false, below = '') {
  const lines = [];
  for (const entry of readdirSync(path.join(dir, below), { withFileTypes: true })) {
    const relative = below ? `${below}/${entry.name}` : entry.name;
    if (skip(relative)) continue;
    if (entry.isDirectory()) lines.push(...listFiles(dir, skip, relative));
    else if (entry.isFile())
      lines.push(`${relative} ${sha(readFileSync(path.join(dir, relative)))}`);
    else throw new Error(`${relative} is neither a file nor a folder`);
  }
  return lines.sort();
}

const hashFolder = (dir, skip) => sha(listFiles(dir, skip).join('\n'));
const hashFiles = (files) => sha(files.map((file) => sha(readFileSync(file))).join('\n'));

/** One hash per thing the clean step depends on. Throws when one can't be read. */
export function prebuildInputs({ root, env }) {
  const at = (...parts) => path.join(root, ...parts);
  const optional = (files) => files.filter((file) => existsSync(file));
  const variables = Object.keys(env)
    .filter((name) => ENV_NAMES.test(name))
    .sort()
    .map((name) => `${name}=${env[name]}`);
  const dotEnv = readdirSync(root)
    .filter((name) => name.startsWith('.env'))
    .sort();
  return {
    'environment variables': sha(
      [...variables, ...dotEnv.map((name) => `${name} ${hashFiles([at(name)])}`)].join('\n'),
    ),
    'Node version': sha(process.version),
    'app.config.ts': hashFiles([at('app.config.ts')]),
    plugins: hashFolder(at('plugins')),
    'icons and images': hashFolder(at('assets')),
    'Firebase files': sha(
      [
        hashFolder(at('firebase-config', env.APP_ENV)),
        hashFiles(
          optional([env.GOOGLE_SERVICES_JSON, env.GOOGLE_SERVICE_INFO_PLIST].filter(Boolean)),
        ),
      ].join('\n'),
    ),
    'native modules': hashFolder(at('modules'), (file) =>
      /^[^/]+\/android\/(build|\.cxx|\.gradle)$/.test(file),
    ),
    'package.json or the lock file': hashFiles([at('package.json'), at('package-lock.json')]),
    'installed packages': hashFiles([at('node_modules', '.package-lock.json')]),
    'build scripts': hashFiles([
      at('scripts', 'build-android-release.mjs'),
      at('scripts', 'android-prebuild.mjs'),
    ]),
  };
}

const hashAndroid = (root) =>
  hashFolder(path.join(root, 'android'), (file) => BUILD_OUTPUT.has(file));

/** The Firebase project android/ was made for, or undefined. */
function androidProject(root) {
  const file = path.join(root, 'android', 'app', 'google-services.json');
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, 'utf8')).project_info?.project_id;
}

/**
 * Whether android/ can be kept: `{ keep, reason, inputs }`. Pass `inputs` to `savePrebuild` after the
 * clean step; it is undefined when they can't be read, and then nothing is saved.
 */
export function decidePrebuild({ root, env, forceClean = false }) {
  if (env.APP_ENV !== 'dev') return { keep: false, reason: 'prod builds always run it' };
  let inputs;
  try {
    inputs = prebuildInputs({ root, env });
    const clean = (reason) => ({ keep: false, reason, inputs });
    if (forceClean) return clean('--clean');
    if (!existsSync(path.join(root, 'android'))) return clean('there is no android/ folder yet');
    const project = androidProject(root);
    if (project !== 'karyavali-dev')
      return clean(`android/ was made for ${project ?? 'an unknown project'}`);
    const recordFile = path.join(root, 'android', RECORD);
    if (!existsSync(recordFile)) return clean('no record of how android/ was made');
    const record = JSON.parse(readFileSync(recordFile, 'utf8'));
    const names = new Set([...Object.keys(inputs), ...Object.keys(record.inputs)]);
    const changed = [...names].filter((name) => inputs[name] !== record.inputs[name]);
    if (changed.length) return clean(`changed: ${changed.join(', ')}`);
    if (hashAndroid(root) !== record.android) return clean('files in android/ were changed');
    return { keep: true, reason: 'nothing it depends on has changed', inputs };
  } catch (error) {
    return { keep: false, reason: `could not compare (${error.message})`, inputs };
  }
}

/** Before the clean step: from here on android/ counts as unknown until `savePrebuild`. */
export function forgetPrebuild(root) {
  rmSync(path.join(root, 'android', RECORD), { force: true });
}

/**
 * After a successful clean step; `inputs` as they were before it. Without a record the next build
 * runs the clean step again, so a failure here never stops this build.
 */
export function savePrebuild({ root, inputs, log = () => {} }) {
  if (!inputs) return;
  try {
    const record = { inputs, android: hashAndroid(root) };
    writeFileSync(path.join(root, 'android', RECORD), `${JSON.stringify(record, null, 2)}\n`);
  } catch (error) {
    forgetPrebuild(root);
    log(`The next build remakes android/ too: ${error.message}`);
  }
}
