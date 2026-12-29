/**
 * KD-39 Nudge end to end on the emulators: anyone who can change the task's Status (Owner or
 * Member, or any assignee, members of the project or not; not only its creator) nudges an open task; assignees other than the nudger on Karyavali who haven't
 * done their part get an Inbox row and a push (Reminders channel, their language); people not on
 * Karyavali yet are returned for WhatsApp; once per task per day per person who nudges.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns, localDayKey, type NudgeResult } from '@karyavali/shared';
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
let val: TestUser;
let sam: TestUser;
let dan: string;
const P = 'nudgeproj';

type Row = Record<string, unknown> & { id: string };

async function nudgeRows(pid: string): Promise<Row[]> {
  const snap = await db.collection(`people/${pid}/inbox`).where('type', '==', 'nudged').get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function pushes(token: string): Promise<Record<string, unknown>[]> {
  const snap = await db.collection('_pushLog').where('tokens', 'array-contains', token).get();
  return snap.docs
    .map((d) => d.data())
    .filter((m) => (m.data as Record<string, string> | undefined)?.type === 'nudged');
}

async function addTask(id: string, o: Record<string, unknown> = {}): Promise<void> {
  await db.doc(`projects/${P}/tasks/${id}`).set({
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
  [alice, bob, carol, vic, val, sam] = await Promise.all([
    signUp(nextPhone()),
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
  // In one save, as the app does it: onMemberWrite makes memberIds from the members it finds, so one
  // by one the last of them is off the project for a moment.
  const home = db.batch();
  home.set(db.doc(`projects/${P}`), {
    name: 'Home',
    key: 'HOME',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid, bob.pid, vic.pid, val.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
  // Alice owns the project, Bob is a Member, Vic and Val are Viewers (Vic assigned to t1, Val
  // not); Carol and Dan are assigned to tasks only (not members); Sam is a stranger.
  for (const [pid, role] of [
    [alice.pid, 'owner'],
    [bob.pid, 'member'],
    [vic.pid, 'viewer'],
    [val.pid, 'viewer'],
  ] as const)
    home.set(db.doc(`projects/${P}/members/${pid}`), {
      role,
      state: 'active',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
  await home.commit();
  for (const [pid, token] of [
    [bob.pid, 'tok-nudge-bob'],
    [carol.pid, 'tok-nudge-carol'],
  ] as const)
    await db.doc(`people/${pid}/devices/d1`).set({
      token,
      platform: 'android',
      appVersion: '1',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  await addTask('t1', {
    title: 'Fix the gate',
    assigneeIds: [alice.pid, bob.pid, carol.pid, vic.pid, dan],
    completion: { mode: 'all', doneBy: {} },
  });
});

afterAll(async () => {
  await cleanup();
});

describe('nudgeTask', () => {
  it('refuses people who can not change the Status, strangers and signed-out callers', async () => {
    // Val is a Viewer not assigned to t1: she can see it but not move its Status.
    await expectStatus(val.call('nudgeTask', { projectId: P, taskId: 't1' }), 'PERMISSION_DENIED');
    // Sam can't even see the task: he learns nothing about it.
    await expectStatus(sam.call('nudgeTask', { projectId: P, taskId: 't1' }), 'NOT_FOUND');
    await expectStatus(
      callFunction('nudgeTask', { projectId: P, taskId: 't1' }),
      'UNAUTHENTICATED',
    );
    await expectStatus(alice.call('nudgeTask', { projectId: P }), 'INVALID_ARGUMENT');
    await expectStatus(alice.call('nudgeTask', { projectId: P, taskId: 'nope' }), 'NOT_FOUND');
  });

  it('nudges assignees on Karyavali, in their language, and returns the others', async () => {
    const res = await alice.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't1' });
    expect(res.ok).toBe(true);
    expect([...res.nudgedIds].sort()).toEqual([bob.pid, carol.pid, vic.pid].sort());
    expect(res.notOnAppIds).toEqual([dan]);

    const [row] = await nudgeRows(bob.pid);
    expect(row).toMatchObject({
      type: 'nudged',
      taskId: 't1',
      projectId: P,
      actorIds: [alice.pid],
      readAt: null,
      mergeable: false,
    });
    expect((row?.meta as Record<string, unknown>).taskTitle).toBe('Fix the gate');
    expect(await nudgeRows(alice.pid)).toEqual([]);
    expect(await nudgeRows(dan)).toEqual([]);

    const [bobPush] = await pushes('tok-nudge-bob');
    expect(bobPush?.notification).toEqual({
      title: 'Alice nudged you',
      body: 'Fix the gate · Home',
    });
    expect((bobPush?.data as Record<string, string>).channelId).toBe('reminders');
    expect((bobPush?.data as Record<string, string>).taskId).toBe('t1');
    const [carolPush] = await pushes('tok-nudge-carol');
    expect((carolPush?.notification as { title: string }).title).toBe('Alice ने आपको याद दिलाया');

    const state = await db.doc(`people/${alice.pid}/nudges/t1`).get();
    expect(state.get('recipientIds')).toEqual(res.nudgedIds);
    expect(state.get('dayKey')).toBe(localDayKey(Date.now(), state.get('timeZone') as string));
  });

  it('allows one nudge per task per day per person who nudges', async () => {
    await expectStatus(
      alice.call('nudgeTask', { projectId: P, taskId: 't1' }),
      'RESOURCE_EXHAUSTED',
    );
    expect(await nudgeRows(bob.pid)).toHaveLength(1);
    expect(await pushes('tok-nudge-bob')).toHaveLength(1);

    // Bob, a Member who did not create the task, nudges it the same day: the other assignees
    // (Alice included, never Bob himself) get their own row from him.
    const fromBob = await bob.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't1' });
    expect([...fromBob.nudgedIds].sort()).toEqual([alice.pid, carol.pid, vic.pid].sort());
    expect(fromBob.notOnAppIds).toEqual([dan]);
    const carolRows = await nudgeRows(carol.pid);
    expect(carolRows.map((r) => r.actorIds).sort()).toEqual([[alice.pid], [bob.pid]].sort());
    expect(await pushes('tok-nudge-carol')).toHaveLength(2);
    expect(await nudgeRows(bob.pid)).toHaveLength(1);
    const [aliceRow] = await nudgeRows(alice.pid);
    expect(aliceRow?.actorIds).toEqual([bob.pid]);
    const bobState = await db.doc(`people/${bob.pid}/nudges/t1`).get();
    expect(bobState.get('recipientIds')).toEqual(fromBob.nudgedIds);
    await expectStatus(bob.call('nudgeTask', { projectId: P, taskId: 't1' }), 'RESOURCE_EXHAUSTED');

    // An earlier day's state lets Alice nudge again. Rows are keyed by task, nudger and day
    // (nudgeEventKey), so a second delivery on the same day never adds a second row.
    await db.doc(`people/${alice.pid}/nudges/t1`).update({ dayKey: '2000-01-01' });
    const again = await alice.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't1' });
    expect(again.nudgedIds).toHaveLength(3);
    expect(await nudgeRows(bob.pid)).toHaveLength(1);
    expect(await nudgeRows(carol.pid)).toHaveLength(2);
  });

  it('lets assignees outside the project and assigned Viewers nudge too', async () => {
    // Carol: assigned, not a member (no members doc). Her nudge reaches Alice, Bob and Vic.
    const fromCarol = await carol.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't1' });
    expect([...fromCarol.nudgedIds].sort()).toEqual([alice.pid, bob.pid, vic.pid].sort());
    expect(fromCarol.notOnAppIds).toEqual([dan]);
    // Vic: an assigned Viewer.
    const fromVic = await vic.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't1' });
    expect([...fromVic.nudgedIds].sort()).toEqual([alice.pid, bob.pid, carol.pid].sort());
    const bobRows = await nudgeRows(bob.pid);
    expect(bobRows.map((r) => (r.actorIds as string[])[0]).sort()).toEqual(
      [alice.pid, carol.pid, vic.pid].sort(),
    );
    expect(await nudgeRows(carol.pid)).toHaveLength(3);
    // Their own once-a-day limit applies.
    await expectStatus(
      carol.call('nudgeTask', { projectId: P, taskId: 't1' }),
      'RESOURCE_EXHAUSTED',
    );
    expect(
      (await db.doc(`people/${carol.pid}/nudges/t1`).get()).get('recipientIds') as string[],
    ).toEqual(fromCarol.nudgedIds);
  });

  it('lets someone assigned to a task above it nudge, alone and in a selection (KD-77)', async () => {
    await addTask('above', { title: 'House', assigneeIds: [sam.pid] });
    for (const id of ['below1', 'below2'])
      await addTask(id, {
        title: id,
        parentId: 'above',
        ancestorIds: ['above'],
        inheritedIds: [sam.pid],
        assigneeIds: [bob.pid],
      });
    const one = await sam.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 'below1' });
    expect(one.nudgedIds).toEqual([bob.pid]);
    const many = await sam.call<{ ok: boolean }>('nudgeTasks', {
      tasks: [
        { projectId: P, taskId: 'below1' },
        { projectId: P, taskId: 'below2' },
        { projectId: P, taskId: 't1' },
      ],
    });
    expect(many.ok).toBe(true);
    expect((await db.doc(`people/${sam.pid}/nudges/below2`).get()).exists).toBe(true);
    // t1 is not theirs: nothing is sent, and they learn nothing about it.
    expect((await db.doc(`people/${sam.pid}/nudges/t1`).get()).exists).toBe(false);
    await expectStatus(sam.call('nudgeTask', { projectId: P, taskId: 't1' }), 'NOT_FOUND');
  });

  it('skips people who did their part and refuses tasks with no one to nudge', async () => {
    await addTask('t2', {
      assigneeIds: [bob.pid, carol.pid],
      completion: { mode: 'all', doneBy: { [carol.pid]: FieldValue.serverTimestamp() } },
    });
    const res = await alice.call<NudgeResult>('nudgeTask', { projectId: P, taskId: 't2' });
    expect(res.nudgedIds).toEqual([bob.pid]);

    await addTask('t3', { assigneeIds: [dan] });
    await expectStatus(
      alice.call('nudgeTask', { projectId: P, taskId: 't3' }),
      'FAILED_PRECONDITION',
    );
    expect(await db.doc(`people/${alice.pid}/nudges/t3`).get()).toHaveProperty('exists', false);

    await addTask('t4', { assigneeIds: [bob.pid], statusCategory: 'done', columnId: 'done' });
    await expectStatus(
      alice.call('nudgeTask', { projectId: P, taskId: 't4' }),
      'FAILED_PRECONDITION',
    );
    await addTask('t5', { assigneeIds: [alice.pid] });
    await expectStatus(
      alice.call('nudgeTask', { projectId: P, taskId: 't5' }),
      'FAILED_PRECONDITION',
    );
  });
});
