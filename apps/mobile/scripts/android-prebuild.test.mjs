// Unit test of the clean-step decision (no build): node --test apps/mobile/scripts/android-prebuild.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { decidePrebuild, forgetPrebuild, RECORD, savePrebuild } from './android-prebuild.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEV = { APP_ENV: 'dev', PATH: '/bin' };
const services = (project) => JSON.stringify({ project_info: { project_id: project } });

/** A small app folder whose android/ was just made for dev. */
function madeForDev(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kd69-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  for (const file of [
    'app.config.ts',
    'package.json',
    'package-lock.json',
    'node_modules/.package-lock.json',
    'plugins/signing.js',
    'assets/images/icon.png',
    'modules/notify/android/src/Notify.kt',
    'scripts/build-android-release.mjs',
    'scripts/android-prebuild.mjs',
    'firebase-config/dev/google-services.json',
    'firebase-config/prod/google-services.json',
    'android/app/build.gradle',
    'src/app.tsx',
  ])
    write(file, `first ${file}`);
  write('android/app/google-services.json', services('karyavali-dev'));
  const { inputs } = decidePrebuild({ root, env: DEV });
  savePrebuild({ root, inputs });
  return { root, write };
}

test('dev keeps android/ when nothing changed', (t) => {
  const { root } = madeForDev(t);
  assert.equal(decidePrebuild({ root, env: DEV }).keep, true);
});

test('app code, prod files and what a build writes do not matter', (t) => {
  const { root, write } = madeForDev(t);
  for (const file of [
    'src/app.tsx',
    'firebase-config/prod/google-services.json',
    'modules/notify/android/build/out.txt',
    'modules/notify/android/.cxx/out.txt',
    'android/.gradle/history.bin',
    'android/build/generated/autolinking.json',
    'android/app/build/out.apk',
    'android/app/.cxx/ninja',
    'android/local.properties',
  ])
    write(file, 'second');
  const { keep, reason } = decidePrebuild({ root, env: { ...DEV, PATH: '/other' } });
  assert.equal(keep, true, reason);
});

for (const [file, reason] of [
  ['app.config.ts', /app\.config\.ts/],
  ['package.json', /package\.json/],
  ['package-lock.json', /lock file/],
  ['node_modules/.package-lock.json', /installed packages/],
  ['plugins/signing.js', /plugins/],
  ['plugins/new.js', /plugins/],
  ['assets/images/icon.png', /icons/],
  ['modules/notify/android/src/Notify.kt', /native modules/],
  ['modules/notify/android/src/build/New.kt', /native modules/],
  ['firebase-config/dev/google-services.json', /Firebase files/],
  ['scripts/build-android-release.mjs', /build scripts/],
  ['.env.local', /environment variables/],
  ['android/app/build.gradle', /files in android/],
  ['android/app/src/main/new.xml', /files in android/],
  ['android/' + RECORD, /could not compare/],
])
  test(`a changed or new ${file} means a clean step`, (t) => {
    const { root, write } = madeForDev(t);
    write(file, 'second');
    const result = decidePrebuild({ root, env: DEV });
    assert.equal(result.keep, false);
    assert.match(result.reason, reason);
  });

for (const file of [
  'android',
  'android/app/google-services.json',
  'android/' + RECORD,
  'android/app/build.gradle',
  'app.config.ts',
  'node_modules/.package-lock.json',
  'firebase-config/dev',
])
  test(`a missing ${file} means a clean step`, (t) => {
    const { root } = madeForDev(t);
    rmSync(path.join(root, file), { recursive: true });
    assert.equal(decidePrebuild({ root, env: DEV }).keep, false);
  });

test('another environment variable of the config means a clean step', (t) => {
  const { root } = madeForDev(t);
  for (const name of ['EAS_PROJECT_ID', 'GOOGLE_SERVICES_JSON', 'EXPO_PUBLIC_X', 'NODE_ENV'])
    assert.equal(decidePrebuild({ root, env: { ...DEV, [name]: 'x' } }).keep, false, name);
});

test('android/ made for prod means a clean step, even with a matching record', (t) => {
  const { root, write } = madeForDev(t);
  write('android/app/google-services.json', services('karyavali-prod'));
  savePrebuild({ root, inputs: decidePrebuild({ root, env: DEV }).inputs });
  const { keep, reason } = decidePrebuild({ root, env: DEV });
  assert.equal(keep, false);
  assert.match(reason, /karyavali-prod/);
});

test('prod always runs the clean step and leaves no record for dev', (t) => {
  const { root } = madeForDev(t);
  const { keep, inputs } = decidePrebuild({ root, env: { APP_ENV: 'prod' } });
  assert.equal(keep, false);
  forgetPrebuild(root);
  savePrebuild({ root, inputs });
  assert.match(decidePrebuild({ root, env: DEV }).reason, /no record/);
});

test('--clean runs it in any case, and an interrupted clean step is not trusted', (t) => {
  const { root } = madeForDev(t);
  assert.equal(decidePrebuild({ root, env: DEV, forceClean: true }).keep, false);
  forgetPrebuild(root);
  assert.equal(decidePrebuild({ root, env: DEV }).keep, false);
});

test('the record holds hashes, no values', (t) => {
  const { root } = madeForDev(t);
  const env = { ...DEV, EXPO_TOKEN: 'secret-value' };
  savePrebuild({ root, inputs: decidePrebuild({ root, env }).inputs });
  assert.doesNotMatch(readFileSync(path.join(root, 'android', RECORD), 'utf8'), /secret-value/);
});

test('app.config.ts reads no other source file (add it to prebuildInputs if it does)', () => {
  const config = readFileSync(path.join(here, '..', 'app.config.ts'), 'utf8');
  assert.doesNotMatch(config, /(from|import|require\()\s*['"]\./);
});

test('--no-prebuild is refused for prod', () => {
  const env = { ...process.env };
  delete env.APP_ENV;
  const script = path.join(here, 'build-android-release.mjs');
  for (const extra of [[], ['--aab'], ['--phone']]) {
    const args = [script, '--prod', '--no-prebuild', ...extra];
    const { status, stdout } = spawnSync(process.execPath, args, { env, encoding: 'utf8' });
    assert.equal(status, 1);
    assert.match(stdout, /not allowed for prod/);
  }
});
