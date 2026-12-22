/**
 * KD-36 deleteAccount on the emulators: the preview plan, the confirmation,
 * what is deleted, handed over, left and unassigned, nothing left behind under
 * deleted projects, a retry after a failed step, and a repeat call.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns, type DeleteAccountResult } from '@karyavali/shared';
import { deleteAccount as runDeletion, type AccountDeps } from '../../src/account/service';
import {
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  signUp,
  testPhoneKey,
  waitFor,
  type TestUser,
} from './helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let erin: TestUser;

const SHARED = 'acc_shared'; // Alice owns; Bob (Member, earlier) and Carol (Viewer)
const THEIRS = 'acc_theirs'; // Bob owns; Alice is a Member
const SOLO = 'acc_solo'; // Alice only, and someone not on Karyavali yet

const docData = async (path: string) => (await db.doc(path).get()).data();
const exists = async (path: string) => (await db.doc(path).get()).exists;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function task(creator: string, o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Task',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    completion: { mode: 'any', doneBy: {} },
    creatorId: creator,
    archived: false,
    deletedAt: null,
    parentId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: creator,
    ...o,
  };
}

async function project(id: string, owner: string, members: [string, string, number, string?][]) {
  await db.doc(`projects/${id}`).set({
    name: id,
    key: 'ACC',
    nextNumber: 1,
    ownerId: owner,
    memberIds: [owner],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: owner,
  });
  for (const [personId, role, addedAtMs, state] of members)
    await db.doc(`projects/${id}/members/${personId}`).set({
      role,
      state: state ?? 'active',
      addedBy: owner,
      addedAt: new Date(addedAtMs),
      via: personId === owner ? 'creator' : 'invite',
    });
  const want = members.map((m) => m[0]).sort();
  await waitFor(async () => {
    const ids = ((await docData(`projects/${id}`))?.memberIds as string[]) ?? [];
    return ids.length === want.length && [...ids].sort().every((v, i) => v === want[i]);
  }, `${id} memberIds`);
}

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol, erin] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await waitFor(() => exists(`projects/personal_${alice.pid}`), "Alice's Personal project");
  await waitFor(() => exists(`projects/personal_${erin.pid}`), "Erin's Personal project");
  await db.doc(`people/dormant1`).set({ state: 'dormant', phoneE164: '+919999999999' });

  await project(SHARED, alice.pid, [
    [alice.pid, 'owner', 1],
    [carol.pid, 'viewer', 2],
    [bob.pid, 'member', 3],
  ]);
  await project(THEIRS, bob.pid, [
    [bob.pid, 'owner', 1],
    [alice.pid, 'member', 2],
  ]);
  await project(SOLO, alice.pid, [
    [alice.pid, 'owner', 1],
    ['dormant1', 'member', 2, 'pending'],
  ]);

  await db
    .doc(`projects/${SHARED}/tasks/s1`)
    .set(task(alice.pid, { assigneeIds: [alice.pid, bob.pid] }));
  await db.doc(`projects/${SHARED}/tasks/s1/comments/c1`).set({
    authorId: alice.pid,
    body: 'Hello',
    parentCommentId: null,
    mentionIds: [],
    reactions: {},
    createdAt: FieldValue.serverTimestamp(),
    editedAt: null,
    deletedAt: null,
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
  await db.doc(`projects/${THEIRS}/tasks/t1`).set(
    task(bob.pid, {
      assigneeIds: [alice.pid],
      completion: { mode: 'all', doneBy: { [alice.pid]: new Date() } },
    }),
  );
  await db.doc(`projects/${SOLO}/tasks/o1`).set(task(alice.pid, { title: 'Private plan' }));
  await db.doc(`projects/${SOLO}/tasks/o1/comments/c1`).set({
    authorId: alice.pid,
    body: 'Only mine',
    parentCommentId: null,
    mentionIds: [],
    reactions: {},
    createdAt: FieldValue.serverTimestamp(),
    editedAt: null,
    deletedAt: null,
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
  // A Relation from the Solo task to Bob's task: both sides exist after the trigger.
  await db.doc(`projects/${SOLO}/tasks/o1/links/${THEIRS}__t1`).set({
    type: 'relates_to',
    otherProjectId: THEIRS,
    otherTaskId: 't1',
    createdBy: alice.pid,
    createdAt: FieldValue.serverTimestamp(),
    deletedAt: null,
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
  await waitFor(
    () => exists(`projects/${THEIRS}/tasks/t1/links/${SOLO}__o1`),
    'the inverse Relation',
  );
  await db.doc(`people/${bob.pid}/groups/g1`).set({
    name: 'Family',
    memberPersonIds: [alice.pid, carol.pid],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await db.doc(`people/${alice.pid}/pins/p1`).set({ projectId: SHARED });
  await db.doc(`people/${alice.pid}/savedFilters/f1`).set({ name: 'Mine' });
});

afterAll(async () => {
  await cleanup();
});

describe('deleteAccount (KD-36)', () => {
  it('previews the plan without changing anything', async () => {
    const res = await alice.call<DeleteAccountResult>('deleteAccount', { preview: true });
    expect(res.plan.deleteProjects.map((p) => p.projectId)).toEqual([
      `personal_${alice.pid}`,
      SOLO,
    ]);
    expect(res.plan.handOver).toEqual([
      { projectId: SHARED, name: SHARED, personal: false, toPersonId: bob.pid },
    ]);
    expect(res.plan.leaveProjects.map((p) => p.projectId)).toEqual([THEIRS]);
    expect(res.plan.assignedTaskCount).toBe(2);
    expect(res.deleted).toBeUndefined();
    expect(await exists(`people/${alice.pid}`)).toBe(true);
  });

  it('needs the confirmation and a signed-in caller', async () => {
    await expectStatus(alice.call('deleteAccount', {}), 'INVALID_ARGUMENT');
    await expectStatus(alice.call('deleteAccount', { confirm: 'delete' }), 'INVALID_ARGUMENT');
    const anonymous = await fetch(
      `http://127.0.0.1:25001/demo-karyavali/asia-south1/deleteAccount`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: { confirm: 'DELETE' } }),
      },
    );
    expect(((await anonymous.json()) as { error?: { status: string } }).error?.status).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('deletes, hands over, leaves and unassigns, then deletes the Auth user', async () => {
    const res = await alice.call<DeleteAccountResult>('deleteAccount', { confirm: 'DELETE' });
    expect(res.deleted).toMatchObject({ projects: 2, handedOver: 1, left: 1, unassigned: 2 });

    // Own data.
    await expect(getAuth().getUser(alice.uid)).rejects.toMatchObject({
      code: 'auth/user-not-found',
    });
    expect(await exists(`people/${alice.pid}`)).toBe(false);
    expect(await db.doc(`people/${alice.pid}`).listCollections()).toEqual([]);
    expect(await exists(`peoplePublic/${alice.pid}`)).toBe(false);
    expect(await exists(`phoneKeys/${testPhoneKey(alice.phone)}`)).toBe(false);

    // Deleted projects, with nothing written under them afterwards by triggers.
    for (const id of [`personal_${alice.pid}`, SOLO]) {
      expect(await exists(`projects/${id}`)).toBe(false);
      expect(await exists(`projectCards/${id}`)).toBe(false);
    }
    await sleep(4000);
    for (const id of [`personal_${alice.pid}`, SOLO]) {
      expect(await db.doc(`projects/${id}`).listCollections()).toEqual([]);
      expect(await exists(`projects/${id}`)).toBe(false);
    }
    // The other side of the cross-project Relation is gone.
    expect(await exists(`projects/${THEIRS}/tasks/t1/links/${SOLO}__o1`)).toBe(false);

    // Shared project: Bob (the longest-standing Member, over the earlier Viewer) owns it.
    const shared = await waitFor(async () => {
      const d = await docData(`projects/${SHARED}`);
      return (d?.memberIds as string[]).includes(alice.pid) ? null : d;
    }, 'Alice out of the shared project');
    expect(shared.ownerId).toBe(bob.pid);
    expect((await docData(`projects/${SHARED}/members/${bob.pid}`))?.role).toBe('owner');
    expect(await exists(`projects/${SHARED}/members/${alice.pid}`)).toBe(false);
    const sharedHistory = (await db.collection(`projects/${SHARED}/audit`).get()).docs.map(
      (d) => d.get('type') as string,
    );
    expect(sharedHistory).toEqual(expect.arrayContaining(['owner_transferred', 'member_left']));
    // Her task stays, without her; her comment stays.
    expect((await docData(`projects/${SHARED}/tasks/s1`))?.assigneeIds).toEqual([bob.pid]);
    expect((await docData(`projects/${SHARED}/tasks/s1/comments/c1`))?.body).toBe('Hello');
    await waitFor(async () => {
      const h = await db.collection(`projects/${SHARED}/tasks/s1/audit`).get();
      return h.docs.some(
        (d) => d.get('type') === 'assignee_removed' && d.get('meta.self') === true,
      );
    }, '"unassigned themselves" History');

    // Bob's project: she left; her part done and her assignment are gone.
    expect(await exists(`projects/${THEIRS}/members/${alice.pid}`)).toBe(false);
    const t1 = await docData(`projects/${THEIRS}/tasks/t1`);
    expect(t1?.assigneeIds).toEqual([]);
    expect(t1?.completion).toEqual({ mode: 'all', doneBy: {} });
    await waitFor(
      async () =>
        JSON.stringify((await docData(`projects/${THEIRS}/tasks/t1`))?.responsibleIds) ===
        JSON.stringify([bob.pid]),
      'responsibleIds back to the creator',
    );

    // Bob's group no longer holds her.
    expect((await docData(`people/${bob.pid}/groups/g1`))?.memberPersonIds).toEqual([carol.pid]);

    // Bob is told he owns the project now; no "unassigned themselves" pushes.
    const inbox = await waitFor(async () => {
      const s = await db.collection(`people/${bob.pid}/inbox`).get();
      const types = s.docs.map((d) => d.get('type') as string);
      return types.includes('owner_transferred') ? types : null;
    }, "Bob's Inbox");
    expect(inbox).not.toContain('unassigned_self');
  });

  it('runs again safely when everything is already gone', async () => {
    const res = await alice
      .call<DeleteAccountResult>('deleteAccount', { confirm: 'DELETE' })
      .catch((err: unknown) => err as { status?: string });
    // The emulator may refuse the token of a deleted user; either way nothing breaks.
    if ('ok' in res) {
      expect(res.plan.deleteProjects).toEqual([]);
      expect(res.plan.handOver).toEqual([]);
    } else expect(res.status).toBe('UNAUTHENTICATED');
  });

  it('keeps the Auth user and the profile when a step fails, and finishes on the retry', async () => {
    const deletedUsers: string[] = [];
    const deps = (failFiles: boolean): AccountDeps => ({
      db,
      deleteFiles: () =>
        failFiles ? Promise.reject(new Error('storage down')) : Promise.resolve(),
      deleteAuthUser: (uid) => {
        deletedUsers.push(uid);
        return Promise.resolve();
      },
      phoneKeyOf: testPhoneKey,
    });
    const caller = { pid: erin.pid, uid: erin.uid, phone: erin.phone };
    await expect(runDeletion(deps(true), caller)).rejects.toMatchObject({
      failed: [`delete personal_${erin.pid}`],
    });
    expect(deletedUsers).toEqual([]);
    expect(await exists(`people/${erin.pid}`)).toBe(true);
    expect(await exists(`projects/personal_${erin.pid}`)).toBe(true);

    const done = await runDeletion(deps(false), caller);
    expect(await exists(`projects/personal_${erin.pid}`)).toBe(false);
    expect(done.deleted.projects).toBe(1);
    expect(deletedUsers).toEqual([erin.uid]);
    expect(await exists(`people/${erin.pid}`)).toBe(false);
    expect(await exists(`phoneKeys/${testPhoneKey(erin.phone)}`)).toBe(false);
  });
});
