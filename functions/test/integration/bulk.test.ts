/**
 * KD-48 bulk changes end to end on the emulators: many task writes with one `bulkId` give each
 * person one Inbox row and one push, each task keeps its own History entry, and a change that
 * stops arriving is sent by the schedule.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  BULK_IDLE_MS,
  BULK_KEEP_MS,
  buildBulkChange,
  bulkPatch,
  defaultColumns,
  type BulkAction,
  type BulkFields,
  type BulkItem,
} from '@karyavali/shared';
import { sweepBulkChanges } from '../../src/notify/bulk';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
const P = 'bulkproj';
const columns = defaultColumns();

const now = () => FieldValue.serverTimestamp();

async function addTasks(ids: string[], o: (id: string) => Record<string, unknown>): Promise<void> {
  const batch = db.batch();
  for (const id of ids)
    batch.set(db.doc(`projects/${P}/tasks/${id}`), {
      kind: 'task',
      title: `Task ${id}`,
      columnId: 'todo',
      statusCategory: 'open',
      order: 'a0',
      tagIds: [],
      assigneeIds: [],
      completion: { mode: 'any', doneBy: {} },
      creatorId: alice.pid,
      archived: false,
      deletedAt: null,
      parentId: null,
      createdAt: now(),
      updatedAt: now(),
      lastModifiedBy: alice.pid,
      ...o(id),
    });
  await batch.commit();
  // The create triggers are done once every task has its number.
  await waitFor(async () => {
    const snaps = await db.getAll(...ids.map((id) => db.doc(`projects/${P}/tasks/${id}`)));
    return snaps.every((s) => typeof s.get('number') === 'number');
  }, 'numbers');
}

const change = (bulkId: string, ids: string[], columnId: string, expected = ids.length) =>
  act(alice, 'status', bulkId, ids, { columnId, expected });

const lists = {
  add: (l: string[]) => FieldValue.arrayUnion(...l),
  remove: (l: string[]) => FieldValue.arrayRemove(...l),
};
async function act(
  by: TestUser,
  action: BulkAction,
  bulkId: string,
  ids: string[],
  {
    columnId = null,
    expected = ids.length,
    personIds,
    fields,
  }: {
    columnId?: string | null;
    expected?: number;
    personIds?: string[];
    fields?: BulkFields;
  } = {},
) {
  await db
    .doc(`people/${by.pid}/bulkChanges/${bulkId}`)
    .set(buildBulkChange<unknown>({ action, expected }, now()));
  const snaps = await db.getAll(...ids.map((id) => db.doc(`projects/${P}/tasks/${id}`)));
  const batch = db.batch();
  for (const s of snaps) {
    const task = { ...s.data(), id: s.id, projectId: P } as BulkItem['task'];
    batch.update(
      s.ref,
      bulkPatch<unknown>(
        action,
        { task, role: 'owner', project: { columns } },
        {
          pid: by.pid,
          bulkId,
          order: 'a1',
          columnId,
          ...(personIds ? { personIds } : {}),
          ...(fields ? { fields } : {}),
          toTime: (ms) => Timestamp.fromMillis(ms),
          lists,
        },
        now(),
      ),
    );
  }
  await batch.commit();
}

const rows = async (pid: string, bulkId: string) =>
  (await db.collection(`people/${pid}/inbox`).get()).docs.filter((d) =>
    d.id.startsWith(`bulk_${alice.pid}_${bulkId}_`),
  );
const record = (bulkId: string) => db.doc(`people/${alice.pid}/bulkChanges/${bulkId}`).get();
const pushes = async (type: string) =>
  (await db.collection('_pushLog').where('tokens', 'array-contains', 'tok-bulk-bob').get()).docs
    .map((d) => d.data())
    .filter((m) => (m.data as Record<string, string>).type === type);

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`people/${alice.pid}`).update({ displayName: 'Alice' });
  await waitFor(
    async () => (await db.doc(`peoplePublic/${alice.pid}`).get()).get('displayName') === 'Alice',
    'public name',
  );
  await db.doc(`projects/${P}`).set({
    name: 'Home',
    key: 'HOME',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid, bob.pid],
    columns,
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: now(),
    updatedAt: now(),
    lastModifiedBy: alice.pid,
  });
  for (const [pid, role] of [
    [alice.pid, 'owner'],
    [bob.pid, 'member'],
  ] as const)
    await db.doc(`projects/${P}/members/${pid}`).set({
      role,
      state: 'active',
      addedBy: alice.pid,
      addedAt: now(),
      via: 'creator',
    });
  await db.doc(`people/${bob.pid}/devices/d1`).set({
    token: 'tok-bulk-bob',
    platform: 'android',
    appVersion: '1',
    createdAt: now(),
    updatedAt: now(),
  });
});

afterAll(async () => {
  await cleanup();
});

describe('a bulk change', () => {
  it('sends one row and one push per person, and keeps History per task', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `a${i}`);
    // Bob is on every task, Carol on one.
    await addTasks(ids, (id) => ({
      assigneeIds: id === 'a0' ? [bob.pid, carol.pid] : [bob.pid],
    }));
    await change('one', ids, 'doing');
    await waitFor(async () => (await record('one')).get('state') === 'sent', 'the change sent');

    const [row, ...more] = await rows(bob.pid, 'one');
    expect(more).toEqual([]);
    expect(row?.data()).toMatchObject({
      type: 'status_moved_tasks',
      count: 1,
      projectId: P,
      taskId: null,
      actorIds: [alice.pid],
      meta: { taskCount: 30, projectName: 'Home' },
    });
    const pages = await row!.ref.collection('taskPages').get();
    const listed = pages.docs.flatMap((d) => d.get('tasks') as { taskId: string }[]);
    expect(listed.map((t) => t.taskId).sort()).toEqual([...ids].sort());
    const pushed = await pushes('status_moved_tasks');
    expect(pushed).toHaveLength(1);
    expect((pushed[0]!.notification as { title: string }).title).toMatch(/^Alice moved 30 tasks/);
    // Not one per task besides.
    expect(await pushes('status_moved')).toEqual([]);

    // One task: today's ordinary row, which opens it.
    const [single] = await rows(carol.pid, 'one');
    expect(single?.data()).toMatchObject({ type: 'status_moved', taskId: 'a0' });
    expect(await rows(alice.pid, 'one')).toEqual([]);

    for (const id of ['a0', 'a29']) {
      const audit = await db
        .collection(`projects/${P}/tasks/${id}/audit`)
        .where('type', '==', 'status_moved')
        .get();
      expect(audit.size).toBe(1);
      const all = await db.collection(`projects/${P}/tasks/${id}/audit`).get();
      expect(all.docs.some((d) => d.get('field') === 'bulkId')).toBe(false);
    }
  });

  it('sends what arrived when the rest stays away, then the rest by itself', async () => {
    const [first, rest] = [
      ['b0', 'b1', 'b2'],
      ['b3', 'b4'],
    ];
    await addTasks([...first, ...rest], () => ({ assigneeIds: [bob.pid] }));
    await change('half', first, 'doing', 5);
    const parts = db.collection(`people/${alice.pid}/bulkChanges/half/parts`);
    await waitFor(async () => (await parts.get()).size === 3, 'three parts');
    // Too early: nothing is sent.
    await sweepBulkChanges(db, Date.now());
    expect(await rows(bob.pid, 'half')).toEqual([]);

    const later = Date.now() + BULK_IDLE_MS + 60_000;
    await sweepBulkChanges(db, later);
    await sweepBulkChanges(db, later);
    let got = await rows(bob.pid, 'half');
    expect(got.map((r) => r.get('meta.taskCount') as number)).toEqual([3]);
    expect((await record('half')).get('state')).toBe('open');

    // The app is open again: the last two groups arrive.
    const batch = db.batch();
    for (const id of rest)
      batch.update(db.doc(`projects/${P}/tasks/${id}`), {
        columnId: 'doing',
        statusCategory: 'in_progress',
        bulkId: 'half',
        lastModifiedBy: alice.pid,
        updatedAt: now(),
      });
    await batch.commit();
    await waitFor(async () => (await record('half')).get('state') === 'sent', 'the rest sent');
    got = await rows(bob.pid, 'half');
    expect(got.map((r) => r.get('meta.taskCount') as number).sort()).toEqual([2, 3]);
  });

  it('deletes and restores with the subtasks, tells no one, and keeps History per task', async () => {
    const parents = Array.from({ length: 12 }, (_, i) => `d${i}`);
    const subs = parents.map((id) => `${id}s`);
    await addTasks(parents, () => ({ assigneeIds: [alice.pid] }));
    await addTasks([...subs, 'alone'], (id) => ({
      parentId: id === 'alone' ? 'd0' : id.slice(0, -1),
      ancestorIds: [id === 'alone' ? 'd0' : id.slice(0, -1)],
      assigneeIds: [alice.pid],
    }));
    const live = async (ids: string[]) =>
      (await db.getAll(...ids.map((id) => db.doc(`projects/${P}/tasks/${id}`)))).filter(
        (s) => s.get('deletedAt') == null,
      ).length;
    const sent = (bulkId: string) =>
      waitFor(
        async () =>
          (await db.doc(`people/${bob.pid}/bulkChanges/${bulkId}`).get()).get('state') === 'sent',
        `${bulkId} counted`,
      );
    // This one was deleted by itself before: it does not come back with its parent.
    await act(bob, 'delete', 'del0', ['alone']);
    await sent('del0');

    await act(bob, 'delete', 'del1', parents);
    await sent('del1');
    await waitFor(async () => (await live([...parents, ...subs])) === 0, 'subtasks deleted too');
    await act(bob, 'restore', 'res1', parents);
    await sent('res1');
    await waitFor(async () => (await live([...parents, ...subs])) === 24, 'subtasks back too');
    expect(await live(['alone'])).toBe(0);

    await act(bob, 'archive', 'arc1', parents);
    await sent('arc1');
    await act(bob, 'unarchive', 'una1', parents);
    await sent('una1');

    const audit = await db.collection(`projects/${P}/tasks/d3/audit`).get();
    const count = (type: string) => audit.docs.filter((d) => d.get('type') === type).length;
    for (const type of ['task_deleted', 'task_restored', 'task_archived', 'task_unarchived'])
      expect(count(type), type).toBe(1);
    const inbox = await db.collection(`people/${alice.pid}/inbox`).get();
    expect(inbox.docs.filter((d) => d.id.startsWith(`bulk_${bob.pid}_`))).toEqual([]);
    expect(inbox.docs.filter((d) => /^d\d/.test(String(d.get('taskId'))))).toEqual([]);
  });

  it('assigns many tasks: one row and one push for each person; leaving tells the creator', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
    // Bob is on the last one already, so he gets 11; Carol gets one.
    await addTasks(ids, (id) => ({ assigneeIds: id === 'p11' ? [bob.pid] : [] }));
    const sent = (by: TestUser, bulkId: string) =>
      waitFor(
        async () =>
          (await db.doc(`people/${by.pid}/bulkChanges/${bulkId}`).get()).get('state') === 'sent',
        `${bulkId} sent`,
      );
    // Making them told Bob about "p11"; from here on he gets no push for one task.
    const single = (await pushes('assigned')).length;
    await act(alice, 'assign', 'asg1', ids, { personIds: [bob.pid] });
    await sent(alice, 'asg1');
    const [row, ...more] = await rows(bob.pid, 'asg1');
    expect(more).toEqual([]);
    expect(row?.data()).toMatchObject({
      type: 'assigned_tasks',
      projectId: P,
      taskId: null,
      meta: { taskCount: 11, projectName: 'Home' },
    });
    const pushed = await pushes('assigned_tasks');
    expect(pushed.map((m) => (m.notification as { title: string }).title)).toEqual([
      'Alice assigned you 11 tasks',
    ]);
    expect(await pushes('assigned')).toHaveLength(single);

    await act(alice, 'assign', 'asg2', ['p0'], { personIds: [carol.pid] });
    await sent(alice, 'asg2');
    expect((await rows(carol.pid, 'asg2'))[0]?.data()).toMatchObject({
      type: 'assigned',
      taskId: 'p0',
    });
    const p0 = await db.doc(`projects/${P}/tasks/p0`).get();
    expect(p0.get('assigneeIds')).toEqual([bob.pid, carol.pid]);

    await act(bob, 'unassign_me', 'una2', ids);
    await sent(bob, 'una2');
    const inbox = await db.collection(`people/${alice.pid}/inbox`).get();
    const told = inbox.docs.find((d) => d.id.startsWith(`bulk_${bob.pid}_una2_`));
    expect(told?.data()).toMatchObject({ type: 'unassigned_self_tasks', meta: { taskCount: 12 } });
    const p5 = await db.doc(`projects/${P}/tasks/p5`).get();
    expect([p5.get('assigneeIds'), p5.get('responsibleIds')]).toEqual([[], [alice.pid]]);
    const audit = await db.collection(`projects/${P}/tasks/p5/audit`).get();
    const types = audit.docs.map((d) => d.get('type') as string);
    expect(types.filter((x) => x === 'assignee_added')).toHaveLength(1);
    expect(types.filter((x) => x === 'assignee_removed')).toHaveLength(1);
  });

  it('changes dates, Priority and tags: History per task, and tells no one', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `f${i}`);
    await addTasks(ids, () => ({ assigneeIds: [bob.pid] }));
    await db.doc(`projects/${P}`).update({ 'tags.g1': { name: 'garden', color: 'green' } });
    const go = async (action: BulkAction, bulkId: string, fields: BulkFields) => {
      await act(alice, action, bulkId, ids, { fields });
      await waitFor(
        async () => (await record(bulkId)).get('state') === 'sent',
        `${bulkId} counted`,
      );
    };
    await go('due', 'due1', { due: { kind: 'day', day: '2027-01-30' } });
    await go('due', 'due2', { due: { kind: 'move', days: 3 } });
    await go('priority', 'pri1', { priority: 'high' });
    await go('tags', 'tag1', { tags: { add: ['g1'], remove: [] } });
    const task = await db.doc(`projects/${P}/tasks/f7`).get();
    expect([task.get('dueDate'), task.get('priority'), task.get('tagIds')]).toEqual([
      '2027-02-02',
      'high',
      ['g1'],
    ]);
    const audit = await db.collection(`projects/${P}/tasks/f7/audit`).get();
    const fieldsChanged = audit.docs.map((d) => d.get('field') as string | null);
    expect(fieldsChanged.filter((f) => f === 'dueAt')).toHaveLength(2);
    expect(fieldsChanged.filter((f) => f === 'priority')).toHaveLength(1);
    expect(audit.docs.filter((d) => d.get('type') === 'tag_added')).toHaveLength(1);
    const inbox = await db.collection(`people/${bob.pid}/inbox`).get();
    const about = inbox.docs.filter(
      (d) => /^f\d/.test(String(d.get('taskId'))) || /_(due|pri|tag)\d_/.test(d.id),
    );
    // Only the rows from creating them, already assigned: nothing from the four changes.
    expect(about.map((d) => d.get('type') as string)).toEqual(ids.map(() => 'assigned'));
  });

  it('treats a bulkId without a record of the writer as an ordinary change', async () => {
    await addTasks(['c0'], () => ({ assigneeIds: [bob.pid] }));
    await db.doc(`projects/${P}/tasks/c0`).update({
      columnId: 'doing',
      statusCategory: 'in_progress',
      bulkId: 'nobody',
      lastModifiedBy: alice.pid,
      updatedAt: now(),
    });
    await waitFor(
      async () =>
        !(
          await db
            .collection(`people/${bob.pid}/inbox`)
            .where('taskId', '==', 'c0')
            .where('type', '==', 'status_moved')
            .get()
        ).empty,
      'an ordinary row',
    );
  });

  it('deletes records after a week, with their parts', async () => {
    const old = db.doc(`people/${alice.pid}/bulkChanges/old`);
    await old.set({
      action: 'status',
      expected: 1,
      state: 'sent',
      createdAt: Timestamp.fromMillis(Date.now() - BULK_KEEP_MS - 60_000),
    });
    await old.collection('parts').doc('x').set({ events: [] });
    await sweepBulkChanges(db, Date.now());
    expect((await old.get()).exists).toBe(false);
    expect((await old.collection('parts').get()).empty).toBe(true);
    expect((await record('one')).exists).toBe(true);
  });
});
