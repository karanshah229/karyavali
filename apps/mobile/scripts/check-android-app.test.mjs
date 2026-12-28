// Unit test of the check on finished apps (no build): node --test apps/mobile/scripts/check-android-app.test.mjs
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';

import { checkAndroidApp } from './check-android-app.mjs';

/** A minimal zip: every other file compressed, no checksums (the reader doesn't use them). */
function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  Object.entries(files).forEach(([name, content], i) => {
    const raw = Buffer.from(content);
    const data = i % 2 ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(i % 2 ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

const HOST = { dev: 'karyavali-dev.web.app', prod: 'karyavali.web.app' };
const NAME = { dev: 'Karyavali Dev', prod: 'Karyavali' };

/** The checked parts of an app; `parts` picks another environment for some of them. */
function app(t, { env, type = 'apk', parts = {}, leaveOut }) {
  const { config = env, resources = env, manifest = env } = parts;
  const settings = JSON.stringify({
    name: NAME[config],
    updates: { requestHeaders: { 'expo-channel-name': config } },
    android: { intentFilters: [{ data: [{ scheme: 'https', host: HOST[config] }] }] },
    extra: { appEnv: config },
  });
  const texts = [
    `\0${NAME[resources]}\0karyavali-${resources}\0`,
    `\0${HOST[manifest]}\0{"expo-channel-name":"${manifest}"}\0`,
  ];
  const files =
    type === 'aab'
      ? {
          'base/assets/app.config': settings,
          'base/resources.pb': texts[0],
          'base/manifest/AndroidManifest.xml': texts[1],
        }
      : {
          'assets/app.config': settings,
          'resources.arsc': texts[0],
          'AndroidManifest.xml': Buffer.from(`x${texts[1]}`, 'utf16le'),
        };
  delete files[leaveOut];
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kd69-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, `app.${type}`);
  writeFileSync(file, zip(files));
  return file;
}

for (const type of ['apk', 'aab'])
  for (const env of ['dev', 'prod']) {
    const other = env === 'dev' ? 'prod' : 'dev';
    test(`${type}: a ${env} app passes as ${env} and fails as ${other}`, (t) => {
      const file = app(t, { env, type });
      assert.deepEqual(checkAndroidApp(file, env), []);
      assert.ok(checkAndroidApp(file, other).length > 5);
    });
    for (const part of ['config', 'resources', 'manifest'])
      test(`${type}: only the ${part} of a ${env} app from ${other} is found`, (t) => {
        const file = app(t, { env, type, parts: { [part]: other } });
        assert.ok(checkAndroidApp(file, env).length > 0);
      });
  }

test('a missing part or an unreadable file is an error, not a pass', (t) => {
  const file = app(t, { env: 'prod', leaveOut: 'resources.arsc' });
  assert.match(checkAndroidApp(file, 'prod').join(), /resources\.arsc is missing/);
  writeFileSync(file, 'no zip');
  assert.match(checkAndroidApp(file, 'prod').join(), /could not be checked/);
  assert.match(checkAndroidApp(`${file}.gone.apk`, 'prod').join(), /could not be checked/);
});
