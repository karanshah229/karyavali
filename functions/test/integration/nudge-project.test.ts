/**
 * KD-49 "Nudge everyone" end to end on the emulators: an Owner or Member nudges every open task
 * of a project at once; each person with open work gets ONE Inbox row and ONE push for all their
 * tasks (one task: it opens that task); tasks already nudged today one by one are left out, and
 * every task covered counts as nudged today; people not on Karyavali yet are returned with their
 * tasks for WhatsApp; once per project per day per person who nudges.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns, type NudgeResult, type ProjectNudgeResult } from '@karyavali/shared';
import {
  callFunction,
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let vic: TestUser;
let sam: TestUser;
let dan: string;
const P = 'nudgeallproj';

type Row = Record<string, unknown> & { id: string };

async function rows(pid: string): Promise<Row[]> {
  const snap = await db.collection(`people/${pid}/inbox`).where('type', '==', 'nudged_tasks').get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function pushes(token: string): Promise<Record<string, unknown>[]> {
  const snap = await db.collection('_pushLog').where('tokens', 'array-contains', token).get();
  return snap.docs
    .map((d) => d.data())
    .filter((m) => (m.data as Record<string, string> | undefined)?.type === 'nudged_tasks');
}

async function setProject(id: string, o: Record<string, unknown> = {}): Promise<void> {
  await db.doc(`projects/${id}`).set({
    name: 'Home',
    key: 'HOME',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid, bob.pid, vic.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
    ...o,
  });
  for (const [pid, role] of [
    [alice.pid, 'owner'],
    [bob.pid, 'member'],
    [vic.pid, 'viewer'],
  ] as const)
    await db.doc(`projects/${id}/members/${pid}`).set({
      role,
      state: 'active',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
}

async function addTask(id: string, o: Record<string, unknown> = {}, project = P): Promise<void> {
  await db.doc(`projects/${project}/tasks/${id}`).set({
    kind: 'task',
    title: `Task ${id}`,
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    completion: { mode: 'any', doneBy: {} },
    creatorId: alice.pid,
    archived: false,
    deletedAt: null,
    parentId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
    ...o,
  });
}

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol, vic, sam] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`people/${alice.pid}`).update({ displayName: 'Alice' });
  await db.doc(`people/${bob.pid}`).update({ displayName: 'Bob' });
  await db.doc(`people/${carol.pid}`).update({ locale: 'hi' });
  await waitFor(
    async () => (await db.doc(`peoplePublic/${alice.pid}`).get()).get('displayName') === 'Alice',
    'alice public name',
  );
  dan = (await alice.call<{ personId: string }>('ensureDormantPerson', { phone: nextPhone() }))
    .personId;
  // Alice owns the project, Bob is a Member, Vic a Viewer; Carol is assigned to tasks only;
  // Dan is not on Karyavali yet; Sam is a stranger.
  await setProject(P);
  for (const [pid, token] of [
    [bob.pid, 'tok-all-bob'],
    [carol.pid, 'tok-all-carol'],
  ] as const)
    await db.doc(`people/${pid}/devices/d1`).set({
      token,
      platform: 'android',
      appVersion: '1',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  await addTask('t1', { title: 'Fix the gate', assigneeIds: [bob.pid, carol.pid] });
  await addTask('t2', { title: 'Paint', assigneeIds: [bob.pid], statusCategory: 'in_progress' });
  await addTask('t3', { assigneeIds: [bob.pid], statusCategory: 'done', columnId: 'done' });
  await addTask('t4', { assigneeIds: [vic.pid], archived: true });
  await addTask('t5', { title: 'Call the plumber', assigneeIds: [dan] });
  await addTask('t6', { assigneeIds: [alice.pid] });
  await addTask('t7', { assigneeIds: [bob.pid], deletedAt: FieldValue.serverTimestamp() });
  await addTask('t8', { title: 'Buy router', assigneeIds: [carol.pid] });
});

afterAll(async () => {
  await cleanup();
});

describe('nudgeProject', () => {
  it('is for Owners and Members of the project only', async () => {
    await expectStatus(vic.call('nudgeProject', { projectId: P }), 'PERMISSION_DENIED');
    // Carol is only assigned to tasks: she can't nudge everyone, and learns nothing.
    await expectStatus(carol.call('nudgeProject', { projectId: P }), 'NOT_FOUND');
    await expectStatus(sam.call('nudgeProject', { projectId: P }), 'NOT_FOUND');
    await expectStatus(alice.call('nudgeProject', { projectId: 'nope' }), 'NOT_FOUND');
    await expectStatus(alice.call('nudgeProject', {}), 'INVALID_ARGUMENT');
    await expectStatus(callFunction('nudgeProject', { projectId: P }), 'UNAUTHENTICATED');
  });

  it('sends one row and one push per person, skipping tasks nudged today', async () => {
    // Alice nudged t8 by itself first: "Nudge everyone" leaves it out.
    await alice.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't8' });

    const res = await alice.call<ProjectNudgeResult>('nudgeProject', { projectId: P });
    expect(res.ok).toBe(true);
    expect([...res.nudgedIds].sort()).toEqual([bob.pid, carol.pid].sort());
    expect(res.taskCount).toBe(2);
    expect(res.notOnApp).toEqual([{ personId: dan, taskIds: ['t5'] }]);

    // Bob: two tasks, one row about the project (tap opens his tasks there).
    const bobRows = await rows(bob.pid);
    expect(bobRows).toHaveLength(1);
    expect(bobRows[0]).toMatchObject({
      type: 'nudged_tasks',
      projectId: P,
      taskId: null,
      actorIds: [alice.pid],
      readAt: null,
      mergeable: false,
    });
    expect(bobRows[0]?.meta).toMatchObject({ projectName: 'Home', taskCount: 2, taskOnly: false });
    const bobPushes = await pushes('tok-all-bob');
    expect(bobPushes).toHaveLength(1);
    expect(bobPushes[0]?.notification).toEqual({
      title: 'Alice nudged you',
      body: '2 tasks in Home',
    });
    expect((bobPushes[0]?.data as Record<string, string>).channelId).toBe('reminders');

    // Carol: one task (t8 was already nudged today), not a member: the row opens that task.
    const carolRows = await rows(carol.pid);
    expect(carolRows).toHaveLength(1);
    expect(carolRows[0]).toMatchObject({ taskId: 't1', projectId: P });
    expect(carolRows[0]?.meta).toMatchObject({
      taskTitle: 'Fix the gate',
      taskCount: 1,
      taskOnly: true,
    });
    const [carolPush] = await pushes('tok-all-carol');
    expect(carolPush?.notification).toEqual({
      title: 'Alice ने आपको याद दिलाया',
      body: 'Fix the gate · Home',
    });

    // Nobody else: not Alice, not Dan (WhatsApp), not Vic (archived task).
    expect(await rows(alice.pid)).toEqual([]);
    expect(await rows(dan)).toEqual([]);
    expect(await rows(vic.pid)).toEqual([]);

    // Every task covered counts as nudged today; t8 keeps its own nudge.
    const t1 = await db.doc(`people/${alice.pid}/nudges/t1`).get();
    expect(t1.get('via')).toBe('tasks');
    expect([...(t1.get('recipientIds') as string[])].sort()).toEqual([bob.pid, carol.pid].sort());
    expect((await db.doc(`people/${alice.pid}/nudges/t2`).get()).get('recipientIds')).toEqual([
      bob.pid,
    ]);
    expect((await db.doc(`people/${alice.pid}/nudges/t8`).get()).get('via')).toBeUndefined();
    expect((await db.doc(`people/${alice.pid}/nudges/t5`).get()).exists).toBe(false);
    const state = await db.doc(`people/${alice.pid}/projectNudges/${P}`).get();
    expect(state.get('taskCount')).toBe(2);
  });

  it('allows one "Nudge everyone" per project per day per person who nudges', async () => {
    await expectStatus(alice.call('nudgeProject', { projectId: P }), 'RESOURCE_EXHAUSTED');
    // The tasks it covered can't be nudged one by one again today either.
    await expectStatus(
      alice.call('nudgeTask', { projectId: P, taskId: 't1' }),
      'RESOURCE_EXHAUSTED',
    );
    expect(await rows(bob.pid)).toHaveLength(1);

    // Bob, a Member, nudges everyone the same day: never himself.
    const fromBob = await bob.call<ProjectNudgeResult>('nudgeProject', { projectId: P });
    expect([...fromBob.nudgedIds].sort()).toEqual([alice.pid, carol.pid].sort());
    expect(fromBob.taskCount).toBe(3);
    const carolRows = await rows(carol.pid);
    expect(carolRows).toHaveLength(2);
    const fromBobRow = carolRows.find((r) => (r.actorIds as string[])[0] === bob.pid);
    expect(fromBobRow?.meta).toMatchObject({ taskCount: 2, taskOnly: true });
    expect(fromBobRow?.taskId).toBeNull();

    // An earlier day's state lets Alice nudge again; the rows are keyed by project, nudger and
    // day, so the same day never adds a second row.
    await db.doc(`people/${alice.pid}/projectNudges/${P}`).update({ dayKey: '2000-01-01' });
    for (const id of ['t1', 't2'])
      await db.doc(`people/${alice.pid}/nudges/${id}`).update({ dayKey: '2000-01-01' });
    const again = await alice.call<ProjectNudgeResult>('nudgeProject', { projectId: P });
    expect(again.taskCount).toBe(2);
    expect(await rows(bob.pid)).toHaveLength(1);
  });

  it('refuses archived projects and projects with nobody to nudge', async () => {
    await setProject('allarch', { archived: true });
    await addTask('a1', { assigneeIds: [bob.pid] }, 'allarch');
    await expectStatus(alice.call('nudgeProject', { projectId: 'allarch' }), 'FAILED_PRECONDITION');

    await setProject('allempty');
    await addTask('e1', { assigneeIds: [alice.pid] }, 'allempty');
    await expectStatus(
      alice.call('nudgeProject', { projectId: 'allempty' }),
      'FAILED_PRECONDITION',
    );

    // Only people not on Karyavali yet: nothing is sent, the app offers WhatsApp.
    await setProject('alldormant');
    await addTask('d1', { assigneeIds: [dan] }, 'alldormant');
    await expectStatus(
      alice.call('nudgeProject', { projectId: 'alldormant' }),
      'FAILED_PRECONDITION',
    );
    expect((await db.doc(`people/${alice.pid}/projectNudges/alldormant`).get()).exists).toBe(false);
  });

  it('nudges only the tasks it is given (KD-48), several times a day, apart from "Nudge everyone"', async () => {
    const S = 'nudgesel';
    const send = (who: TestUser, taskIds: unknown) =>
      who.call<ProjectNudgeResult>('nudgeProject', { projectId: S, taskIds });
    const inS = async (pid: string) => (await rows(pid)).filter((r) => r.projectId === S);
    await setProject(S);
    await addTask('s1', { assigneeIds: [bob.pid] }, S);
    await addTask('s2', { assigneeIds: [bob.pid] }, S);
    await addTask('s3', { assigneeIds: [bob.pid, carol.pid] }, S);
    await addTask('s4', { assigneeIds: [bob.pid] }, S);
    await addTask('s5', { assigneeIds: [bob.pid], statusCategory: 'done', columnId: 'done' }, S);

    // A bad list never turns into "everyone".
    for (const bad of [
      [],
      null,
      's1',
      [''],
      ['a/b'],
      Array.from({ length: 101 }, (_, i) => `x${i}`),
    ])
      await expectStatus(send(alice, bad), 'INVALID_ARGUMENT');
    expect(await inS(bob.pid)).toEqual([]);

    // Done and unknown tasks are skipped; s3 and s4 are not touched.
    const first = await send(alice, ['s1', 's2', 's2', 's5', 'nope']);
    expect(first).toMatchObject({ nudgedIds: [bob.pid], taskCount: 2 });
    expect((await inS(bob.pid)).map((r) => (r.meta as Row).taskCount)).toEqual([2]);

    // The same tasks again: nothing. Other tasks the same day: a second row.
    await expectStatus(send(alice, ['s2', 's1']), 'FAILED_PRECONDITION');
    expect(await inS(bob.pid)).toHaveLength(1);
    expect((await send(alice, ['s1', 's4'])).taskCount).toBe(1);
    expect(await inS(bob.pid)).toHaveLength(2);

    // The right is per task: Vic (Viewer) none; Carol (only assigned to s3) that one; Sam nothing.
    await expectStatus(send(vic, ['s3']), 'FAILED_PRECONDITION');
    expect(await send(carol, ['s3', 's4'])).toMatchObject({ nudgedIds: [bob.pid], taskCount: 1 });
    await expectStatus(send(carol, ['s4']), 'NOT_FOUND');
    await expectStatus(send(sam, ['s3']), 'NOT_FOUND');

    // "Nudge everyone" is still there today, for what is left (s3).
    const all = await alice.call<ProjectNudgeResult>('nudgeProject', { projectId: S });
    expect(all.taskCount).toBe(1);
    expect([...all.nudgedIds].sort()).toEqual([bob.pid, carol.pid].sort());
  });

  it('sends once when the same tasks are nudged twice at the same moment', async () => {
    const S = 'nudgetwice';
    await setProject(S);
    await addTask('w1', { assigneeIds: [bob.pid] }, S);
    await addTask('w2', { assigneeIds: [bob.pid] }, S);
    const call = () => alice.call('nudgeProject', { projectId: S, taskIds: ['w1', 'w2'] });
    await Promise.allSettled([call(), call()]);
    expect((await rows(bob.pid)).filter((r) => r.projectId === S)).toHaveLength(1);
  });
});
