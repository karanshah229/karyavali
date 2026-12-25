/**
 * KD-49 "Nudge everyone" end to end on the emulators: an Owner or Member nudges every open task
 * of a project at once; each person with open work gets ONE Inbox row and ONE push for all their
 * tasks (one task: it opens that task); tasks already nudged today one by one are left out, and
 * every task covered counts as nudged today; people not on Karyavali yet are returned with their
 * tasks for WhatsApp; once per project per day per person who nudges.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import {
  defaultColumns,
  type BulkListTask,
  type NudgeResult,
  type NudgeTasksResult,
  type ProjectNudgeResult,
} from '@karyavali/shared';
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

  it('never takes a list of tasks for "everyone": those have their own call', async () => {
    for (const taskIds of [['t1'], [], null])
      await expectStatus(alice.call('nudgeProject', { projectId: P, taskIds }), 'INVALID_ARGUMENT');
  });
});

/** KD-61: the selected tasks, of any number of projects. */
describe('nudgeTasks', () => {
  const send = (who: TestUser, tasks: unknown) =>
    who.call<NudgeTasksResult>('nudgeTasks', { tasks });
  const refs = (projectId: string, ...ids: string[]) =>
    ids.map((taskId) => ({ projectId, taskId }));
  const token = async (pid: string, value: string) =>
    db.doc(`people/${pid}/devices/d1`).set({
      token: value,
      platform: 'android',
      appVersion: '1',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  const clearRows = async () => {
    for (const { pid } of [alice, bob, carol, vic])
      for (const d of (await db.collection(`people/${pid}/inbox`).get()).docs)
        await db.recursiveDelete(d.ref);
  };
  const listOf = async (pid: string, rowId: string) =>
    (
      await db.collection(`people/${pid}/inbox/${rowId}/taskPages`).orderBy('index').get()
    ).docs.flatMap((d) => d.get('tasks') as BulkListTask[]);

  it('refuses a bad list and people who are not signed in', async () => {
    for (const bad of [
      undefined,
      [],
      null,
      't1',
      [null],
      ['t1'],
      [{ projectId: P }],
      [{ projectId: P, taskId: 'a/b' }],
    ])
      await expectStatus(send(alice, bad), 'INVALID_ARGUMENT');
    await expectStatus(callFunction('nudgeTasks', { tasks: refs(P, 't1') }), 'UNAUTHENTICATED');
  });

  it('sends one row and one push per person across projects, with the tasks listed', async () => {
    await clearRows();
    await token(bob.pid, 'tok-many-bob');
    await setProject('many1');
    await setProject('many2', { name: 'Shop', key: 'SHOP' });
    await setProject('manyarch', { archived: true });
    await addTask('m1', { title: 'One', number: 1, assigneeIds: [bob.pid] }, 'many1');
    await addTask('m2', { title: 'Two', assigneeIds: [bob.pid, carol.pid] }, 'many1');
    await addTask('m3', { title: 'Three', assigneeIds: [bob.pid, dan] }, 'many2');
    await addTask('m4', { assigneeIds: [bob.pid], statusCategory: 'done' }, 'many2');
    await addTask('m5', { assigneeIds: [bob.pid] }, 'manyarch');

    const res = await send(alice, [
      ...refs('many1', 'm1', 'm2', 'm2', 'nope'),
      ...refs('many2', 'm3', 'm4'),
      ...refs('manyarch', 'm5'),
      ...refs('noproject', 'x'),
    ]);
    expect(res.taskCount).toBe(3);
    expect([...res.nudgedIds].sort()).toEqual([bob.pid, carol.pid].sort());
    expect(res.notOnApp).toEqual([
      { personId: dan, tasks: [{ projectId: 'many2', taskId: 'm3' }] },
    ]);

    const [bobRow, ...more] = await rows(bob.pid);
    expect(more).toEqual([]);
    expect(bobRow).toMatchObject({ projectId: null, taskId: null, actorIds: [alice.pid] });
    expect(bobRow?.meta).toEqual({ projectName: null, taskCount: 3, taskList: true });
    expect(await listOf(bob.pid, bobRow?.id ?? '')).toEqual([
      { projectId: 'many1', taskId: 'm1', title: 'One', shortId: 'HOME-1', projectName: 'Home' },
      { projectId: 'many1', taskId: 'm2', title: 'Two', shortId: null, projectName: 'Home' },
      { projectId: 'many2', taskId: 'm3', title: 'Three', shortId: null, projectName: 'Shop' },
    ]);
    const sent = await pushes('tok-many-bob');
    expect(sent.map((m) => m.notification)).toEqual([
      { title: 'Alice nudged you', body: '3 tasks' },
    ]);

    // One task only: the ordinary text, and the row opens the task.
    const [carolRow] = await rows(carol.pid);
    expect(carolRow).toMatchObject({ projectId: 'many1', taskId: 'm2' });
    expect(carolRow?.meta).toMatchObject({ taskTitle: 'Two', taskCount: 1, taskOnly: true });
    // The once-a-day "Nudge everyone" is still free.
    expect((await db.doc(`people/${alice.pid}/projectNudges/many1`).get()).exists).toBe(false);
  });

  it('sends a second selection the same day for the tasks not nudged yet', async () => {
    await addTask('m6', { assigneeIds: [bob.pid] }, 'many1');
    await addTask('m7', { assigneeIds: [bob.pid] }, 'many1');
    // One of these was nudged by itself, two in the selection before.
    await alice.call<NudgeResult>('nudgeTask', { projectId: 'many1', taskId: 'm7' });
    await clearRows();
    const again = await send(alice, refs('many1', 'm1', 'm2', 'm6', 'm7'));
    expect(again).toMatchObject({ nudgedIds: [bob.pid], taskCount: 1 });
    expect((await rows(bob.pid)).map((r) => r.taskId)).toEqual(['m6']);
    // Nothing left: an empty answer, no row.
    expect(await send(alice, refs('many1', 'm1', 'm6'))).toEqual({
      ok: true,
      nudgedIds: [],
      taskCount: 0,
      notOnApp: [],
    });
    expect(await rows(bob.pid)).toHaveLength(1);
    // Someone else may nudge the same tasks, as for one task.
    expect((await send(bob, refs('many1', 'm2'))).nudgedIds).toEqual([carol.pid]);
  });

  it('checks who may nudge for each task, and tells others nothing', async () => {
    await clearRows();
    await setProject('manyright');
    await addTask('r1', { assigneeIds: [bob.pid, carol.pid] }, 'manyright');
    await addTask('r2', { assigneeIds: [bob.pid] }, 'manyright');
    const both = refs('manyright', 'r1', 'r2');
    const nothing = { ok: true, nudgedIds: [], taskCount: 0, notOnApp: [] };
    expect(await send(vic, both)).toEqual(nothing);
    expect(await send(sam, both)).toEqual(nothing);
    expect(await rows(bob.pid)).toEqual([]);
    // Carol is only assigned to r1, and nudges that one.
    expect(await send(carol, both)).toMatchObject({ nudgedIds: [bob.pid], taskCount: 1 });
  });

  it('nudges 250 tasks in one go', async () => {
    await clearRows();
    await setProject('many250');
    const batch = db.batch();
    const ids = Array.from({ length: 250 }, (_, i) => `b${i}`);
    for (const id of ids)
      batch.set(db.doc(`projects/many250/tasks/${id}`), {
        kind: 'task',
        title: id,
        columnId: 'todo',
        statusCategory: 'open',
        order: 'a0',
        assigneeIds: [bob.pid],
        creatorId: alice.pid,
        completion: { mode: 'any', doneBy: {} },
        archived: false,
        deletedAt: null,
        lastModifiedBy: alice.pid,
      });
    await batch.commit();
    expect(await send(alice, refs('many250', ...ids))).toMatchObject({
      nudgedIds: [bob.pid],
      taskCount: 250,
    });
    const [row, ...more] = await rows(bob.pid);
    expect(more).toEqual([]);
    expect(row?.meta).toMatchObject({ taskCount: 250, projectName: 'Home' });
    expect(await listOf(bob.pid, row?.id ?? '')).toHaveLength(250);
    const nudges = await db
      .collection(`people/${alice.pid}/nudges`)
      .where('projectId', '==', 'many250')
      .count()
      .get();
    expect(nudges.data().count).toBe(250);
    // Let the triggers of 250 new tasks finish, or the tests after this one time out: first their
    // numbers (each is a write of its own), then one more task that waits behind all of them.
    const numbered = db.collection('projects/many250/tasks').where('number', '>', 0).count();
    await waitFor(
      async () => (await numbered.get()).data().count === 250,
      'the 250 tasks to get their numbers',
      240_000,
    );
    await addTask('last', { assigneeIds: [carol.pid] }, 'many250');
    const told = db.collection(`people/${carol.pid}/inbox`).where('taskId', '==', 'last');
    await waitFor(async () => !(await told.get()).empty, 'the last task to be told', 240_000);
  }, 600_000);

  it('nudges a task once when two selections with it are sent at the same moment', async () => {
    await clearRows();
    await setProject('manytwice');
    for (const id of ['w1', 'w2', 'w3']) await addTask(id, { assigneeIds: [bob.pid] }, 'manytwice');
    const [a, b] = await Promise.all([
      send(alice, refs('manytwice', 'w1', 'w2')),
      send(alice, refs('manytwice', 'w2', 'w3')),
    ]);
    expect((a?.taskCount ?? 0) + (b?.taskCount ?? 0)).toBe(3);
    const counts = (await rows(bob.pid)).map((r) => (r.meta as { taskCount: number }).taskCount);
    expect(counts.sort()).toEqual([1, 2]);
  });
});
