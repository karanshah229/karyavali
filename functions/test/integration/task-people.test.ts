/**
 * KD-103 end to end on the emulators, with real triggers and callables: assigned, unassigned, removed,
 * assigned again, leaving, made a Member, a moved task, someone not on Karyavali yet, a changed number
 * and a deleted account.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns } from '@karyavali/shared';
import {
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser;
const P = 'kd103';
const P2 = 'kd103b';
const at = () => ({ updatedAt: FieldValue.serverTimestamp(), lastModifiedBy: alice.pid });

const ref = (id: string, p = P) => db.doc(`projects/${p}/tasks/${id}`);
const create = (id: string, assigneeIds: string[], o: Record<string, unknown> = {}, p = P) =>
  ref(id, p).set({
    kind: 'task',
    title: id,
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds,
    responsibleIds: assigneeIds.length ? assigneeIds : [alice.pid],
    completion: { mode: 'any', doneBy: {} },
    creatorId: alice.pid,
    archived: false,
    deletedAt: null,
    parentId: null,
    ancestorIds: [],
    createdAt: FieldValue.serverTimestamp(),
    ...at(),
    ...o,
  });
const assign = (id: string, ...assigneeIds: string[]) =>
  ref(id).update({
    assigneeIds,
    responsibleIds: assigneeIds.length ? assigneeIds : [alice.pid],
    ...at(),
  });

const ids = async (field: string, p = P) =>
  ((await db.doc(`projectCards/${p}`).get()).get(field) ?? []) as string[];
const isIn = (pid: string, p = P) =>
  waitFor(async () => (await ids('taskPeopleIds', p)).includes(pid), `${pid} in ${p}`);
const isOut = async (pid: string, p = P) => {
  expect(await ids('taskPeopleIds', p)).not.toContain(pid);
};
const history = async (type: string, pid: string, p = P) =>
  (await db.collection(`projects/${p}/audit`).where('type', '==', type).get()).docs
    .map((d) => d.data())
    .filter((e) => (e.meta as { personId?: string } | null)?.personId === pid);
const inbox = async (pid: string) =>
  (await db.collection(`people/${pid}/inbox`).get()).docs.map((d) => d.get('type') as string);
const neverAMember = async (pid: string, p = P) => {
  expect((await db.doc(`projects/${p}`).get()).get('memberIds')).not.toContain(pid);
  expect((await db.doc(`projects/${p}/members/${pid}`).get()).exists).toBe(false);
};

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol, dave] = (await Promise.all(
    Array.from({ length: 4 }, () => signUp(nextPhone())),
  )) as [TestUser, TestUser, TestUser, TestUser];
  for (const id of [P, P2]) {
    await db.doc(`projects/${id}`).set({
      name: id,
      key: id === P ? 'ONE' : 'TWO',
      nextNumber: 1,
      ownerId: alice.pid,
      memberIds: [alice.pid, bob.pid],
      columns: defaultColumns(),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: alice.pid,
    });
    for (const [u, role] of [
      [alice, 'owner'],
      [bob, 'member'],
    ] as const)
      await db.doc(`projects/${id}/members/${u.pid}`).set({
        role,
        state: 'active',
        addedBy: alice.pid,
        addedAt: FieldValue.serverTimestamp(),
        via: role === 'owner' ? 'creator' : 'invite',
      });
  }
});
afterAll(cleanup);

describe('someone with own tasks only', () => {
  it('is in the project when assigned, gets only the assignment in the Inbox, and stays', async () => {
    await create('A', [carol.pid]);
    await isIn(carol.pid);
    await assign('A');
    await waitFor(async () => !(await ids('taskAccessIds')).includes(carol.pid), 'no task left');
    await sleep(1500);
    expect(await ids('taskPeopleIds')).toEqual([carol.pid]);
    expect(await ids('accessIds')).toContain(carol.pid);
    expect(await history('task_person_added', carol.pid)).toHaveLength(1);
    expect(await inbox(carol.pid)).not.toContain('added_to_project');
    await neverAMember(carol.pid);
  });

  it('is removed by the Owner only, and told', async () => {
    const remove = { projectId: P, personId: carol.pid };
    await expectStatus(bob.call('removeMember', remove), 'FAILED_PRECONDITION');
    await expectStatus(carol.call('removeMember', remove), 'FAILED_PRECONDITION');
    expect(await alice.call('removeMember', remove)).toEqual({ ok: true, unassignedCount: 0 });
    await isOut(carol.pid);
    expect(await ids('accessIds')).not.toContain(carol.pid);
    expect(await history('member_removed', carol.pid)).toMatchObject([
      { actorId: alice.pid, meta: { role: null, unassignedCount: 0 } },
    ]);
    await waitFor(async () => (await inbox(carol.pid)).includes('removed_from_project'), 'told');
    await expectStatus(alice.call('removeMember', remove), 'FAILED_PRECONDITION');
  });

  it('removed but still assigned: keeps the task, and is back with the next assignment', async () => {
    await assign('A', carol.pid);
    await isIn(carol.pid);
    await alice.call('removeMember', { projectId: P, personId: carol.pid });
    await isOut(carol.pid);
    expect(await ids('taskAccessIds')).toContain(carol.pid);
    expect((await ref('A').get()).get('assigneeIds')).toEqual([carol.pid]);
    // Editing that task is not an assignment.
    await ref('A').update({ title: 'Edited', ...at() });
    await sleep(2500);
    await isOut(carol.pid);
    await create('B', [carol.pid]);
    await isIn(carol.pid);
  });

  it('removed and unassigned in one go', async () => {
    const res = await alice.call('removeMember', {
      projectId: P,
      personId: carol.pid,
      unassign: true,
    });
    expect(res).toEqual({ ok: true, unassignedCount: 2 });
    await waitFor(async () => !(await ids('accessIds')).includes(carol.pid), 'no access');
    await isOut(carol.pid);
  });

  it('leaves alone and keeps the tasks; the Owner is told', async () => {
    await assign('A', carol.pid);
    await isIn(carol.pid);
    await carol.call('leaveProject', { projectId: P });
    await isOut(carol.pid);
    expect((await ref('A').get()).get('assigneeIds')).toEqual([carol.pid]);
    expect(await history('member_left', carol.pid)).toMatchObject([{ meta: { role: null } }]);
    await waitFor(async () => (await inbox(alice.pid)).includes('member_left'), 'owner told');
    await expectStatus(carol.call('leaveProject', { projectId: P }), 'FAILED_PRECONDITION');
  });

  it('made a Member, they are one; removed as one, they are out', async () => {
    await assign('A');
    await assign('A', carol.pid);
    await isIn(carol.pid);
    await db.doc(`projects/${P}/members/${carol.pid}`).set({
      role: 'member',
      state: 'active',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
    await waitFor(
      async () =>
        (await ids('memberIds')).includes(carol.pid) &&
        !(await ids('taskPeopleIds')).includes(carol.pid),
      'a member',
    );
    await alice.call('removeMember', { projectId: P, personId: carol.pid });
    await waitFor(async () => !(await ids('memberIds')).includes(carol.pid), 'no member');
    await sleep(1500);
    await isOut(carol.pid);
    await neverAMember(carol.pid);
  });
});

describe('other ways', () => {
  it('a moved task adds its people there, and they stay here', async () => {
    await create('M', [dave.pid]);
    await isIn(dave.pid);
    await alice.call('moveTask', { projectId: P, taskId: 'M', toProjectId: P2 });
    await isIn(dave.pid, P2);
    await isIn(dave.pid);
    await neverAMember(dave.pid, P2);
  });

  it('someone not on Karyavali yet is in at once, and still after signing up', async () => {
    const phone = nextPhone();
    const { personId } = await alice.call<{ personId: string }>('ensureDormantPerson', { phone });
    await create('D', [personId]);
    await isIn(personId);
    const user = await signUp(phone);
    expect(user.pid).toBe(personId);
    await sleep(1500);
    await isIn(personId);
    await neverAMember(personId);
  });

  it('a changed number: the new one is in, the old one only where a task stays', async () => {
    const old = await signUp(nextPhone());
    await create('N', [old.pid]);
    // Bob's task stays with the old number.
    await create('N2', [old.pid], { creatorId: bob.pid });
    await create('N3', [old.pid], {}, P2);
    await isIn(old.pid);
    await isIn(old.pid, P2);
    const { toPersonId } = await alice.call<{ toPersonId: string }>('reassignPerson', {
      fromPersonId: old.pid,
      toPhoneE164: nextPhone(),
      scope: 'all_mine',
    });
    await isIn(toPersonId);
    await isIn(toPersonId, P2);
    await isOut(old.pid, P2);
    expect((await ref('N2').get()).get('assigneeIds')).toEqual([old.pid]);
    await isIn(old.pid);
    await neverAMember(toPersonId);
  });

  it('a deleted account is out everywhere, with nothing left', async () => {
    await assign('A', dave.pid);
    await dave.call('deleteAccount', { confirm: 'DELETE' });
    await sleep(3000);
    for (const p of [P, P2]) {
      await isOut(dave.pid, p);
      expect(await ids('accessIds', p)).not.toContain(dave.pid);
      expect((await db.doc(`projects/${p}/taskPeople/${dave.pid}`).get()).exists).toBe(false);
    }
  });
});
