/**
 * KD-41 Default assignee on the emulators: changes by the Owner go to project History, and a
 * person who leaves (or is removed) stops being the default, without a History entry of its own.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns } from '@karyavali/shared';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
const P = 'kd41proj';

const project = async () => (await db.doc(`projects/${P}`).get()).data() ?? {};

async function events(type: string) {
  const snap = await db.collection(`projects/${P}/audit`).orderBy('at').get();
  return snap.docs.map((d) => d.data()).filter((e) => e.type === type);
}

async function addMember(personId: string, role: string) {
  await db.doc(`projects/${P}/members/${personId}`).set({
    role,
    state: 'active',
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'invite',
  });
  await waitFor(
    async () => ((await project()).memberIds as string[]).includes(personId),
    `${personId} in memberIds`,
  );
}

async function setDefault(value: string | null) {
  await db.doc(`projects/${P}`).update({
    defaultAssignee: value,
    lastModifiedBy: alice.pid,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`projects/${P}`).set({
    name: 'Home',
    key: 'HOME',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: alice.pid,
  });
  await db.doc(`projects/${P}/members/${alice.pid}`).set({
    role: 'owner',
    state: 'active',
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'creator',
  });
  await addMember(bob.pid, 'member');
  await addMember(carol.pid, 'member');
});
afterAll(async () => {
  await cleanup();
});

describe('KD-41 default assignee', () => {
  it('each change by the Owner is in project History', async () => {
    await setDefault(bob.pid);
    await waitFor(async () => (await events('default_assignee_changed')).length === 1, 'person');
    await setDefault('creator');
    await waitFor(async () => (await events('default_assignee_changed')).length === 2, 'creator');
    await setDefault(null);
    await waitFor(async () => (await events('default_assignee_changed')).length === 3, 'none');
    const list = await events('default_assignee_changed');
    expect(list.map((e): unknown[] => [e.old, e.new])).toEqual([
      [null, bob.pid],
      [bob.pid, 'creator'],
      ['creator', null],
    ]);
    expect(list[0]).toMatchObject({ actorId: alice.pid, field: 'defaultAssignee' });
  });

  it('is cleared when that person leaves, with no History entry of its own', async () => {
    await setDefault(carol.pid);
    await waitFor(async () => (await events('default_assignee_changed')).length === 4, 'carol');
    await carol.call('leaveProject', { projectId: P });
    await waitFor(
      async () => !((await project()).memberIds as string[]).includes(carol.pid),
      'carol left',
    );
    await waitFor(async () => (await project()).defaultAssignee === null, 'default cleared');
    await waitFor(async () => (await events('member_left')).length === 1, 'member_left');
    expect(await events('default_assignee_changed')).toHaveLength(4);
  });

  it('"Whoever creates the task" stays when people leave', async () => {
    await setDefault('creator');
    await waitFor(async () => (await events('default_assignee_changed')).length === 5, 'creator');
    await bob.call('leaveProject', { projectId: P });
    await waitFor(
      async () => !((await project()).memberIds as string[]).includes(bob.pid),
      'bob left',
    );
    expect((await project()).defaultAssignee).toBe('creator');
  });
});
