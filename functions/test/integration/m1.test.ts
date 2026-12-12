import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import {
  addChecklistItem,
  buildNewProject,
  buildNewTask,
  deleteColumn,
  deleteTag,
  editTask,
  moveTask,
  restoreTask,
  setChecklistItemDone,
  setTaskArchived,
  setTaskParent,
  softDeleteTask,
  updateColumn,
  upsertTag,
  type Project,
} from '@karyavali/shared';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

let alice: TestUser;
const P = 'm1proj';
const ST = FieldValue.serverTimestamp();
type Ev = Record<string, unknown> & { type: string; meta: Record<string, unknown> | null };

const taskRef = (id: string) => db.doc(`projects/${P}/tasks/${id}`);

async function events(taskId: string): Promise<Ev[]> {
  const snap = await db.collection(`projects/${P}/tasks/${taskId}/audit`).orderBy('at').get();
  return snap.docs.map((d) => d.data() as Ev);
}
async function waitForEvent(taskId: string, pred: (e: Ev) => boolean, what: string) {
  return waitFor(async () => (await events(taskId)).find(pred), what);
}
async function project(): Promise<Project<unknown>> {
  return (await db.doc(`projects/${P}`).get()).data() as Project<unknown>;
}
async function createTask(id: string, o: Partial<Parameters<typeof buildNewTask>[0]> = {}) {
  const t = buildNewTask(
    {
      project: await project(),
      title: id,
      columnId: 'todo',
      order: 'a0',
      creatorId: alice.pid,
      ...o,
    },
    ST,
  );
  await taskRef(id).set(t);
  await waitForEvent(id, (e) => e.type === 'task_created', `${id} created`);
}
async function field(id: string, name: string) {
  return (await taskRef(id).get()).get(name) as unknown;
}

beforeAll(async () => {
  await clearFirestore();
  alice = await signUp(nextPhone());
  const { project: p, ownerMember } = buildNewProject(
    { name: 'Home', key: 'HOME', ownerId: alice.pid },
    ST,
  );
  await db.doc(`projects/${P}`).set(p);
  await db.doc(`projects/${P}/members/${alice.pid}`).set(ownerMember);
});
afterAll(async () => {
  await cleanup();
});

describe('M1 History', () => {
  it('status moves carry Status names; edits, tags, checklist, archive are typed', async () => {
    await createTask('h1');
    const [created] = await events('h1');
    expect(created!.meta).toMatchObject({ columnName: 'To do', parentId: null });

    const proj = await project();
    await taskRef('h1').update(
      moveTask(
        {
          project: proj,
          task: {
            statusCategory: 'open',
            completion: { mode: 'any', doneBy: {} },
            assigneeIds: [],
          },
          columnId: 'doing',
          order: 'a0',
          actorId: alice.pid,
        },
        ST,
      ),
    );
    const moved = await waitForEvent('h1', (e) => e.type === 'status_moved', 'status_moved');
    expect(moved).toMatchObject({
      actorId: alice.pid,
      old: 'todo',
      new: 'doing',
      meta: {
        oldName: 'To do',
        newName: 'In progress',
        oldCategory: 'open',
        newCategory: 'in_progress',
      },
    });

    await db
      .doc(`projects/${P}`)
      .update(upsertTag(proj, 'red', { name: 'Urgent', color: 'red' }, alice.pid, ST));
    await taskRef('h1').update(
      editTask(alice.pid, { title: 'Renamed', priority: 'high', tagIds: ['red'] }, ST),
    );
    await waitForEvent('h1', (e) => e.type === 'tag_added', 'tag_added');
    const all = await events('h1');
    expect(all.find((e) => e.type === 'tag_added')!.meta).toEqual({ tagId: 'red', name: 'Urgent' });
    expect(all.find((e) => e.field === 'title')).toMatchObject({ old: 'h1', new: 'Renamed' });
    expect(all.find((e) => e.field === 'priority')).toMatchObject({ old: null, new: 'high' });

    await taskRef('h1').update(
      addChecklistItem({ checklist: [] }, { id: 'i1', text: 'Milk' }, alice.pid, undefined, ST),
    );
    await waitForEvent('h1', (e) => e.type === 'checklist_item_added', 'checklist add');
    await taskRef('h1').update(
      setChecklistItemDone(
        { checklist: [{ id: 'i1', text: 'Milk', done: false }] },
        'i1',
        true,
        alice.pid,
        ST,
      ),
    );
    const checked = await waitForEvent(
      'h1',
      (e) => e.type === 'checklist_item_checked',
      'checklist checked',
    );
    expect(checked.meta).toEqual({ itemId: 'i1', text: 'Milk' });

    await taskRef('h1').update(setTaskArchived(alice.pid, true, ST));
    await waitForEvent('h1', (e) => e.type === 'task_archived', 'archived');
    await taskRef('h1').update(setTaskArchived(alice.pid, false, ST));
    await waitForEvent('h1', (e) => e.type === 'task_unarchived', 'unarchived');
  });

  it('corrects an inconsistent statusCategory without History', async () => {
    await createTask('h2');
    await taskRef('h2').update({ statusCategory: 'done', lastModifiedBy: alice.pid });
    await waitFor(async () => (await field('h2', 'statusCategory')) === 'open', 'category fixed');
    await new Promise((r) => setTimeout(r, 1000));
    expect((await events('h2')).map((e) => e.type)).toEqual(['task_created']);
  });
});

describe('subtasks', () => {
  it('ancestorIds, subtask History on parents, reparenting and cycles', async () => {
    await createTask('a');
    await createTask('b', { parent: { id: 'a', ancestorIds: [] } });
    const added = await waitForEvent('a', (e) => e.type === 'subtask_added', 'subtask on a');
    expect(added).toMatchObject({
      actorId: alice.pid,
      new: 'b',
      meta: { taskId: 'b', reason: 'created' },
    });
    // Client sends wrong ancestors: the Function fixes them.
    await taskRef('c').set(
      buildNewTask(
        {
          project: await project(),
          title: 'c',
          columnId: 'todo',
          order: 'a0',
          creatorId: alice.pid,
          parent: { id: 'b', ancestorIds: ['WRONG'] },
        },
        ST,
      ),
    );
    await waitFor(
      async () => JSON.stringify(await field('c', 'ancestorIds')) === '["a","b"]',
      'c ancestors',
    );

    // Reparent b to top level: c follows.
    await createTask('z');
    await taskRef('b').update(setTaskParent('b', { id: 'z', ancestorIds: [] }, alice.pid, ST));
    await waitFor(
      async () => JSON.stringify(await field('c', 'ancestorIds')) === '["z","b"]',
      'c follows reparent',
    );
    await waitForEvent(
      'a',
      (e) => e.type === 'subtask_removed' && e.meta?.reason === 'reparented',
      'removed from a',
    );
    await waitForEvent(
      'z',
      (e) => e.type === 'subtask_added' && e.meta?.reason === 'reparented',
      'added to z',
    );

    // Cycle: z under c (c is below z) is reverted and flagged.
    await taskRef('z').update({
      parentId: 'c',
      ancestorIds: ['z', 'b', 'c'],
      lastModifiedBy: alice.pid,
    });
    await waitFor(async () => {
      const d = (await taskRef('z').get()).data();
      const note = d?.serverNote as { code?: string } | undefined;
      return d?.parentId === null && note?.code === 'parent_cycle' ? d : null;
    }, 'cycle reverted');
    await new Promise((r) => setTimeout(r, 1500));
    expect((await events('z')).some((e) => e.field === 'parentId')).toBe(false);
    expect((await events('c')).some((e) => e.type === 'subtask_added')).toBe(false);
    expect(await field('z', 'ancestorIds')).toEqual([]);
  });

  it('deleting a task deletes its subtree; restoring brings back exactly that', async () => {
    await createTask('r');
    await createTask('r1', { parent: { id: 'r', ancestorIds: [] } });
    await createTask('r2', { parent: { id: 'r1', ancestorIds: ['r'] } });
    await createTask('r3', { parent: { id: 'r', ancestorIds: [] } });
    // r3 was deleted on its own earlier: it must stay deleted after restore.
    await taskRef('r3').update(softDeleteTask(alice.pid, ST));
    await waitForEvent(
      'r',
      (e) => e.type === 'subtask_removed' && e.meta?.reason === 'deleted',
      'r3 removed',
    );

    await taskRef('r').update(softDeleteTask(alice.pid, ST));
    await waitFor(async () => (await field('r2', 'deletedWith')) === 'r', 'r2 cascaded');
    expect(await field('r1', 'deletedWith')).toBe('r');
    expect(await field('r3', 'deletedWith')).toBeFalsy();
    const del = await waitForEvent('r2', (e) => e.type === 'task_deleted', 'r2 deleted event');
    expect(del).toMatchObject({ actorId: alice.pid, meta: { cascadeFrom: 'r' } });

    await taskRef('r').update(restoreTask(alice.pid, ST));
    await waitFor(async () => (await field('r2', 'deletedAt')) === null, 'r2 restored');
    expect(await field('r1', 'deletedAt')).toBeNull();
    expect(await field('r3', 'deletedAt')).not.toBeNull();
    await waitForEvent('r1', (e) => e.type === 'task_restored', 'r1 restored event');
  });
});

describe('project changes', () => {
  it('deleting a Status moves its tasks (incl. archived) to the chosen one, with History', async () => {
    await createTask('d1', { columnId: 'doing' });
    await createTask('d2', { columnId: 'doing' });
    await taskRef('d2').update(setTaskArchived(alice.pid, true, ST));
    await db
      .doc(`projects/${P}`)
      .update(deleteColumn(await project(), 'doing', 'done', alice.pid, ST));

    await waitFor(async () => (await field('d1', 'columnId')) === 'done', 'd1 moved');
    await waitFor(async () => (await field('d2', 'columnId')) === 'done', 'd2 moved');
    expect(await field('d1', 'statusCategory')).toBe('done');
    const moved = await waitForEvent('d1', (e) => e.type === 'status_moved', 'd1 moved event');
    expect(moved).toMatchObject({
      actorId: alice.pid,
      old: 'doing',
      new: 'done',
      meta: { oldName: 'In progress', newName: 'Done', reason: 'status_deleted' },
    });
    const p = await waitFor(async () => {
      const d = await project();
      return d.columnMoves === undefined ? d : null;
    }, 'columnMoves cleared');
    expect(p.deletedColumns?.doing).toEqual({
      name: 'In progress',
      category: 'in_progress',
      movedTo: 'done',
    });

    // A stale phone writes into the deleted Status later: redirected.
    await taskRef('d1').update({
      columnId: 'doing',
      statusCategory: 'in_progress',
      lastModifiedBy: alice.pid,
    });
    await waitFor(async () => {
      const d = (await taskRef('d1').get()).data();
      return d?.columnId === 'done' && d.statusCategory === 'done';
    }, 'stale write redirected');
  });

  it('a Status changing type updates its tasks; a deleted tag leaves every task', async () => {
    await createTask('k1', { tagIds: ['red'] });
    // Add another Not started status, then retype "To do" (contracts keep the type rules).
    const p1 = await project();
    await db.doc(`projects/${P}`).update({
      columns: [...p1.columns, { id: 'new', name: 'New', category: 'open', order: 'Zz' }],
      lastModifiedBy: alice.pid,
    });
    await db
      .doc(`projects/${P}`)
      .update(updateColumn(await project(), 'todo', { category: 'in_progress' }, alice.pid, ST));
    await waitFor(async () => (await field('k1', 'statusCategory')) === 'in_progress', 'retyped');

    await db.doc(`projects/${P}`).update(deleteTag(await project(), 'red', alice.pid, ST));
    await waitFor(
      async () => ((await field('k1', 'tagIds')) as string[]).length === 0,
      'tag removed',
    );
    const ev = await waitForEvent('k1', (e) => e.type === 'tag_removed', 'tag_removed event');
    expect(ev).toMatchObject({ actorId: alice.pid, meta: { tagId: 'red', name: 'Urgent' } });
    expect((await project()).deletedTags?.red).toEqual({ name: 'Urgent', color: 'red' });
  });
});
