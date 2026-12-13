// Unit test of the e2e cleanup selection (no Firebase): node --test scripts/e2e-cleanup.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseArgs, runPrefixes, selectProjects, selectUserDocs } from './e2e-cleanup-select.mjs';

const NOW = Date.UTC(2026, 11, 13, 12);
const HOUR = 3_600_000;
const OLD = { toMillis: () => NOW - 24 * HOUR };
const base = {
  personal: false,
  ownerId: 'u1',
  memberIds: ['u1', 'u2'],
  updatedAt: OLD,
};
const opts = {
  testPids: ['u1', 'u2', 'u3', 'u4'],
  prefixes: ['Offline', 'Imported', 'Pair task'],
  now: NOW,
  minAgeMs: 3 * HOUR,
};

test('collects the prefixes the flows type before ${RUN}', () => {
  const yaml = [
    "env:\n  NAME: 'Offline ${RUN}'\n  KEY: 'O${RUNKEY}'\n- inputText: 'Imported ${RUN}'",
    "TITLE: 'Pair task ${RUN}'\nvisible: 'Offline task ${RUN}.*'",
  ];
  assert.deepEqual(runPrefixes(yaml), ['Imported', 'Offline', 'Pair task']);
});

test('removes only old run-named projects of the test users', () => {
  const projects = [
    { ...base, id: 'a', name: 'Offline 4kq9z' },
    { ...base, id: 'b', name: 'Imported zz01a', memberIds: ['u1'] },
    { ...base, id: 'personal', name: 'Offline 4kq9z', personal: true },
    { ...base, id: 'stranger-owner', name: 'Offline 4kq9z', ownerId: 'x' },
    { ...base, id: 'stranger-member', name: 'Offline 4kq9z', memberIds: ['u1', 'x'] },
    { ...base, id: 'no-members', name: 'Offline 4kq9z', memberIds: [] },
    { ...base, id: 'real-name', name: 'Home' },
    { ...base, id: 'unknown-prefix', name: 'Groceries 4kq9z' },
    { ...base, id: 'long-run', name: 'Offline 4kq9zz' },
    { ...base, id: 'upper-run', name: 'Offline 4KQ9Z' },
    { ...base, id: 'fresh', name: 'Offline 4kq9z', updatedAt: { toMillis: () => NOW - HOUR } },
    { ...base, id: 'no-date', name: 'Offline 4kq9z', updatedAt: null },
  ];
  const { remove, keep } = selectProjects(projects, opts);
  assert.deepEqual(
    remove.map((p) => p.id),
    ['a', 'b'],
  );
  const reasons = Object.fromEntries(keep.map((k) => [k.id, k.reason]));
  assert.equal(reasons.personal, 'personal project');
  assert.equal(reasons['stranger-owner'], 'owner is not an e2e test user');
  assert.equal(reasons['stranger-member'], 'has a member who is not an e2e test user');
  assert.equal(reasons['no-members'], 'has a member who is not an e2e test user');
  for (const id of ['real-name', 'unknown-prefix', 'long-run', 'upper-run'])
    assert.equal(reasons[id], 'name is not "<flow prefix> <run id>"');
  assert.equal(reasons.fresh, 'updated too recently');
  assert.equal(reasons['no-date'], 'updated too recently');
});

test('no prefixes means nothing is removed', () => {
  const { remove } = selectProjects([{ ...base, id: 'a', name: 'Offline 4kq9z' }], {
    ...opts,
    prefixes: [],
  });
  assert.deepEqual(remove, []);
});

test('picks user rows that point at removed projects only', () => {
  const docs = [
    { path: 'people/u1/inbox/1', projectId: 'a' },
    { path: 'people/u1/pins/2', projectId: 'keep' },
    { path: 'people/u1/savedFilters/3' },
  ];
  assert.deepEqual(
    selectUserDocs(docs, ['a']).map((d) => d.path),
    ['people/u1/inbox/1'],
  );
});

test('refuses any project but karyavali-dev and is a dry run by default', () => {
  assert.throws(() => parseArgs([]), /karyavali-dev/);
  assert.throws(() => parseArgs(['--project', 'karyavali-prod']), /karyavali-dev/);
  assert.throws(() => parseArgs(['--project=kamdhenu-todo', '--delete']), /karyavali-dev/);
  assert.deepEqual(parseArgs(['--project', 'karyavali-dev']), {
    project: 'karyavali-dev',
    delete: false,
    minAgeHours: 3,
  });
  assert.equal(parseArgs(['--project=karyavali-dev', '--delete']).delete, true);
  assert.throws(() => parseArgs(['--project', 'karyavali-dev', '--min-age-hours', '0']));
  assert.throws(() => parseArgs(['--project', 'karyavali-dev', '--force']), /Unknown/);
});
