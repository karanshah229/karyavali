// Unit test of the build caches (no build): node --test apps/mobile/scripts/build-cache.test.mjs
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { buildCache, pruneOldest, summarizeTasks } from './build-cache.mjs';

function tempDir(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kd69-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('pruneOldest deletes the oldest results until the folder fits', (t) => {
  const dir = tempDir(t);
  const names = ['a', 'b', 'c'].map((letter) => letter.repeat(32));
  names.forEach((name, i) => {
    writeFileSync(path.join(dir, name), Buffer.alloc(100));
    utimesSync(path.join(dir, name), 1000 + i, 1000 + i);
  });
  writeFileSync(path.join(dir, 'gc.properties'), Buffer.alloc(500));

  assert.deepEqual(pruneOldest(dir, 300), { bytes: 300, deleted: 0 });
  assert.deepEqual(pruneOldest(dir, 250), { bytes: 200, deleted: 1 });
  assert.deepEqual(
    names.map((name) => existsSync(path.join(dir, name))),
    [false, true, true],
  );
  assert.ok(existsSync(path.join(dir, 'gc.properties')), "Gradle's own files stay");
});

test('without ccache only the Gradle cache is used', (t) => {
  const dir = tempDir(t);
  const lines = [];
  const cache = buildCache({
    repoRoot: dir,
    env: { KARYAVALI_BUILD_CACHE_DIR: dir, KARYAVALI_CCACHE: path.join(dir, 'missing') },
    log: (line) => lines.push(line),
  });
  assert.equal(cache.gradleArgs[0], '--build-cache');
  assert.deepEqual(cache.env, { KARYAVALI_GRADLE_CACHE_DIR: path.join(dir, 'gradle') });
  assert.ok(lines.some((line) => line.startsWith('ccache not found')));
  cache.report();
});

test('with ccache the C++ compiler is started through it', (t) => {
  const dir = tempDir(t);
  const ccache = path.join(dir, 'ccache.exe');
  writeFileSync(ccache, '');
  const { env, gradleArgs } = buildCache({
    repoRoot: dir,
    env: {
      KARYAVALI_BUILD_CACHE: 'ccache',
      KARYAVALI_BUILD_CACHE_DIR: dir,
      KARYAVALI_CCACHE: ccache,
    },
  });
  assert.equal(gradleArgs[0], '--init-script');
  assert.ok(!gradleArgs.includes('--build-cache'));
  assert.equal(env.KARYAVALI_CCACHE_LAUNCHER, ccache.replace(/\\/g, '/'));
  assert.equal(env.CCACHE_DIR, path.join(dir, 'ccache'));
  assert.equal(env.CCACHE_BASEDIR, dir);
  assert.ok(env.CCACHE_MAXSIZE);
});

test('off uses no cache, an unknown value stops the build', (t) => {
  const dir = tempDir(t);
  const env = { KARYAVALI_BUILD_CACHE_DIR: dir };
  const off = buildCache({ repoRoot: dir, env: { ...env, KARYAVALI_BUILD_CACHE: 'off' } });
  assert.deepEqual([off.gradleArgs, off.env], [[], {}]);
  assert.ok(!existsSync(path.join(dir, 'gradle')));
  assert.throws(() => buildCache({ repoRoot: dir, env: { ...env, KARYAVALI_BUILD_CACHE: 'on!' } }));
});

test('summarizeTasks counts overlapping steps once in the wall time', () => {
  const tsv = [
    '0\t10000\texecuted\t:app:buildCMakeRelWithDebInfo[arm64-v8a]',
    '5000\t15000\texecuted\t:lib:configureCMakeRelWithDebInfo[x86_64]',
    '15000\t16000\tfrom-cache\t:app:minifyReleaseWithR8',
    '',
  ].join('\n');
  assert.deepEqual(summarizeTasks(tsv), {
    count: 3,
    results: { executed: 2, 'from-cache': 1 },
    parts: { cpp: { wall: 15, work: 20 }, shrink: { wall: 1, work: 1 } },
  });
});
