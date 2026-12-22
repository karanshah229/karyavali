/**
 * KD-36 Delete account: only the deleteAccount callable (Admin SDK) removes an
 * account. A client cannot delete its own profile, public projection, phone
 * index entry or projects, leave as the Owner by deleting its member doc, or
 * set the server-only `deletingAt` mark that silences History while a project
 * is being deleted. It can still read and clear its own private lists.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { defaultColumns } from '@karyavali/shared';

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
    const db = c.firestore();
    await setDoc(doc(db, 'people/alice'), { state: 'active', phoneKey: 'k1' });
    await setDoc(doc(db, 'peoplePublic/alice'), { state: 'active', displayName: 'Alice' });
    await setDoc(doc(db, 'phoneKeys/k1'), { personId: 'alice' });
    await setDoc(doc(db, 'people/alice/pins/p1'), { projectId: 'P', createdAt: null });
    await setDoc(doc(db, 'projects/P'), {
      name: 'Home',
      key: 'HOME',
      nextNumber: 1,
      ownerId: 'alice',
      memberIds: ['alice', 'bob'],
      columns: defaultColumns(),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: 'alice',
    });
    await setDoc(doc(db, 'projects/P/members/alice'), {
      role: 'owner',
      state: 'active',
      addedBy: 'alice',
      addedAt: null,
      via: 'creator',
    });
  });
});

describe('Delete account is server-only (KD-36)', () => {
  it('a person cannot delete their profile, projection or phone index entry', async () => {
    const db = as('alice');
    await assertFails(deleteDoc(doc(db, 'people/alice')));
    await assertFails(deleteDoc(doc(db, 'peoplePublic/alice')));
    await assertFails(deleteDoc(doc(db, 'phoneKeys/k1')));
  });

  it('the Owner cannot delete the project or their own member doc', async () => {
    const db = as('alice');
    await assertFails(deleteDoc(doc(db, 'projects/P')));
    await assertFails(deleteDoc(doc(db, 'projects/P/members/alice')));
  });

  it('nobody can set the deletingAt mark on a project', async () => {
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), {
        deletingAt: serverTimestamp(),
        lastModifiedBy: 'alice',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('other people cannot touch the account', async () => {
    const db = as('bob');
    await assertFails(deleteDoc(doc(db, 'people/alice/pins/p1')));
    await assertFails(deleteDoc(doc(db, 'people/alice')));
  });

  it('a person can still clear their own private lists', async () => {
    await assertSucceeds(deleteDoc(doc(as('alice'), 'people/alice/pins/p1')));
  });
});
