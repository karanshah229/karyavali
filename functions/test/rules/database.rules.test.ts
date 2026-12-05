/**
 * Realtime Database rules (M3 presence, ux-spec 12A.16, E55): presence is
 * readable and writable only by people on the Function-kept access list
 * `taskAccess/{key}/{pid}`; each person writes only their own connections;
 * removing your own entry always works; clients never write the list and read
 * only their own entry.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, remove, set } from 'firebase/database';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { presenceKey, presencePaths } from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const db = (pid: string) => env.authenticatedContext(`uid-${pid}`, { pid }).database();
const KEY = presenceKey('P', 'T1');
const entry = (pid: string, conn = 'c1') => presencePaths.entry(KEY, pid, conn);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
    database: {
      ...hostPort('FIREBASE_DATABASE_EMULATOR_HOST', '127.0.0.1:29000'),
      rules: readFileSync(resolve(__dirname, '../../../database.rules.json'), 'utf8'),
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await set(ref(ctx.database(), presencePaths.access(KEY)), { alice: true, bob: true });
  });
});

describe('presence (RTDB, E55)', () => {
  it('people on the access list write and remove only their own connections', async () => {
    await assertSucceeds(set(ref(db('alice'), entry('alice')), { at: Date.now() }));
    await assertSucceeds(set(ref(db('alice'), entry('alice', 'c2')), { at: Date.now() }));
    await assertSucceeds(remove(ref(db('alice'), entry('alice'))));
    await assertFails(set(ref(db('alice'), entry('bob')), { at: Date.now() }));
    await assertFails(
      set(ref(env.authenticatedContext('uid-x').database(), entry('uid-x')), { at: 1 }),
    );
  });

  it('people not on the list can neither write nor read; removal still works after losing access', async () => {
    await assertFails(set(ref(db('mallory'), entry('mallory')), { at: Date.now() }));
    await assertFails(get(ref(db('mallory'), presencePaths.task(KEY))));
    await assertSucceeds(set(ref(db('bob'), entry('bob')), { at: Date.now() }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await remove(ref(ctx.database(), presencePaths.myAccess(KEY, 'bob')));
    });
    await assertFails(get(ref(db('bob'), presencePaths.task(KEY))));
    await assertFails(set(ref(db('bob'), entry('bob', 'c2')), { at: Date.now() }));
    await assertSucceeds(remove(ref(db('bob'), entry('bob'))));
  });

  it('validates the shape', async () => {
    await assertFails(set(ref(db('alice'), entry('alice')), { at: 'now' }));
    await assertFails(set(ref(db('alice'), entry('alice')), { at: 1, extra: true }));
    await assertFails(set(ref(db('alice'), entry('alice')), true));
    await assertFails(set(ref(db('alice'), presencePaths.task(KEY) + '/alice'), { at: 1 }));
  });

  it('on the list: read the task; never the root, other tasks or other paths', async () => {
    await assertSucceeds(get(ref(db('bob'), presencePaths.task(KEY))));
    await assertFails(get(ref(env.unauthenticatedContext().database(), presencePaths.task(KEY))));
    await assertFails(get(ref(db('bob'), 'presence')));
    await assertFails(get(ref(db('bob'), presencePaths.task(presenceKey('P', 'other')))));
    await assertFails(set(ref(db('bob'), 'other/x'), 1));
  });

  it('the access list: read only your own entry, never written by clients', async () => {
    await assertSucceeds(get(ref(db('alice'), presencePaths.myAccess(KEY, 'alice'))));
    await assertFails(get(ref(db('alice'), presencePaths.myAccess(KEY, 'bob'))));
    await assertFails(get(ref(db('alice'), presencePaths.access(KEY))));
    await assertFails(set(ref(db('alice'), presencePaths.myAccess(KEY, 'alice')), true));
    await assertFails(set(ref(db('mallory'), presencePaths.myAccess(KEY, 'mallory')), true));
  });
});
