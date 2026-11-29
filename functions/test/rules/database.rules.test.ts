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

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const db = (pid: string) => env.authenticatedContext(`uid-${pid}`, { pid }).database();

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
});

describe('presence (RTDB)', () => {
  it('a person writes and removes only their own presence', async () => {
    await assertSucceeds(set(ref(db('alice'), 'presence/T1/alice'), { at: Date.now() }));
    await assertSucceeds(remove(ref(db('alice'), 'presence/T1/alice')));
    await assertFails(set(ref(db('alice'), 'presence/T1/bob'), { at: Date.now() }));
    await assertFails(
      set(ref(env.authenticatedContext('uid-x').database(), 'presence/T1/uid-x'), { at: 1 }),
    );
  });

  it('validates the shape', async () => {
    await assertFails(set(ref(db('alice'), 'presence/T1/alice'), { at: 'now' }));
    await assertFails(set(ref(db('alice'), 'presence/T1/alice'), { at: 1, extra: true }));
    await assertFails(set(ref(db('alice'), 'presence/T1/alice'), true));
  });

  it('signed-in users read; anonymous and other paths are closed', async () => {
    await assertSucceeds(get(ref(db('bob'), 'presence/T1')));
    await assertFails(get(ref(env.unauthenticatedContext().database(), 'presence/T1')));
    await assertFails(get(ref(db('bob'), 'presence')));
    await assertFails(set(ref(db('bob'), 'other/x'), 1));
  });
});
