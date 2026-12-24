/**
 * KD-39 Nudge: people/{pid}/nudges/{taskId} is written only by the nudgeTask callable (Admin
 * SDK), so the once-a-day limit can't be reset from a phone. Its owner may read it. Each person
 * who can edit a task keeps their own state, so two of them can each nudge it the same day.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
    firestore: {
      ...hostPort('FIRESTORE_EMULATOR_HOST', '127.0.0.1:28080'),
      rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'people/alice/nudges/T1'), {
      projectId: 'P',
      taskId: 'T1',
      at: null,
      dayKey: '2026-12-24',
      timeZone: 'Asia/Kolkata',
      recipientIds: ['bob'],
    });
    // Bob (a Member, not the creator) nudged the same task the same day.
    await setDoc(doc(c.firestore(), 'people/bob/nudges/T1'), {
      projectId: 'P',
      taskId: 'T1',
      at: null,
      dayKey: '2026-12-24',
      timeZone: 'Asia/Kolkata',
      recipientIds: ['alice', 'carol'],
    });
  });
});

describe('KD-39 nudges', () => {
  it('each person who nudges reads their own nudge state; nobody else does', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/nudges/T1')));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/nudges/T2')));
    await assertSucceeds(getDoc(doc(as('bob'), 'people/bob/nudges/T1')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/nudges/T1')));
    await assertFails(getDoc(doc(as('alice'), 'people/bob/nudges/T1')));
  });

  it('no client writes it, the owner included (the limit is the server’s)', async () => {
    const mine = doc(as('alice'), 'people/alice/nudges/T1');
    await assertFails(updateDoc(mine, { dayKey: '2026-12-01' }));
    await assertFails(deleteDoc(mine));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/nudges/T2'), { projectId: 'P', taskId: 'T2' }),
    );
    await assertFails(
      setDoc(doc(as('bob'), 'people/alice/nudges/T3'), { projectId: 'P', taskId: 'T3' }),
    );
    await assertFails(updateDoc(doc(as('bob'), 'people/bob/nudges/T1'), { dayKey: '2026-12-01' }));
    await assertFails(deleteDoc(doc(as('bob'), 'people/bob/nudges/T1')));
  });
});
