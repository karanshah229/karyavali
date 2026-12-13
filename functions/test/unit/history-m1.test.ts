import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { defaultColumns } from '@karyavali/shared';
import { diffTask, subtaskDrafts, type DiffContext, type DocData } from '../../src/audit/diff';

const t1 = Timestamp.fromMillis(1_000);
const t2 = Timestamp.fromMillis(2_000);

const ctx: DiffContext = {
  columns: defaultColumns(),
  deletedColumns: { review: { name: 'Review', category: 'in_progress' } },
  tags: { red: { name: 'Urgent' } },
  deletedTags: { old: { name: 'Old tag' } },
};

function task(overrides: DocData = {}): DocData {
  return {
    kind: 'task',
    title: 'Buy milk',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'alice',
    parentId: null,
    ancestorIds: [],
    checklist: [],
    archived: false,
    deletedAt: null,
    lastModifiedBy: 'alice',
    ...overrides,
  };
}

const short = (d: { type: string; field: string | null; old: unknown; new: unknown }[]) =>
  d.map((x) => [x.type, x.field, x.old, x.new]);

describe('M1 History events', () => {
  it('created: names the status and parent', () => {
    const [e] = diffTask(null, task({ columnId: 'doing', parentId: 'P' }), ctx);
    expect(e!.meta).toMatchObject({ columnName: 'In progress', parentId: 'P' });
  });

  it('status moved: names and categories from the project, not the client', () => {
    const [e] = diffTask(task(), task({ columnId: 'done', statusCategory: 'open' }), ctx);
    expect(e).toMatchObject({
      type: 'status_moved',
      old: 'todo',
      new: 'done',
      meta: { oldName: 'To do', newName: 'Done', oldCategory: 'open', newCategory: 'done' },
    });
    expect(e!.meta).not.toHaveProperty('reason');
  });

  it('status moved out of a deleted status says why', () => {
    const [e] = diffTask(
      task({ columnId: 'review', statusCategory: 'in_progress' }),
      task({ columnId: 'doing', statusCategory: 'in_progress' }),
      ctx,
    );
    expect(e!.meta).toMatchObject({
      oldName: 'Review',
      newName: 'In progress',
      reason: 'status_deleted',
    });
  });

  it('unknown columns fall back to client categories and null names', () => {
    const [e] = diffTask(task({ columnId: 'x' }), task({ columnId: 'y', statusCategory: 'done' }));
    expect(e!.meta).toMatchObject({
      oldName: null,
      newName: null,
      oldCategory: 'open',
      newCategory: 'done',
    });
  });

  it('tags added / removed with names (also deleted tags)', () => {
    const d = diffTask(task({ tagIds: ['old'] }), task({ tagIds: ['red', 'nope'] }), ctx);
    expect(d.map((x) => [x.type, x.meta])).toEqual([
      ['tag_added', { tagId: 'red', name: 'Urgent' }],
      ['tag_added', { tagId: 'nope', name: null }],
      ['tag_removed', { tagId: 'old', name: 'Old tag' }],
    ]);
  });

  it('checklist: added, checked, unchecked, edited, removed; reorder is silent', () => {
    const before = task({
      checklist: [
        { id: 'a', text: 'Call shop', done: false },
        { id: 'b', text: 'Pay', done: true },
        { id: 'c', text: 'Gone', done: false },
      ],
    });
    const after = task({
      checklist: [
        { id: 'b', text: 'Pay bill', done: false },
        { id: 'a', text: 'Call shop', done: true },
        { id: 'd', text: 'New', done: true },
        { junk: true },
      ],
    });
    expect(short(diffTask(before, after))).toEqual([
      ['checklist_item_edited', 'checklist', 'Pay', 'Pay bill'],
      ['checklist_item_unchecked', 'checklist', null, 'Pay bill'],
      ['checklist_item_checked', 'checklist', null, 'Call shop'],
      ['checklist_item_added', 'checklist', null, 'New'],
      ['checklist_item_checked', 'checklist', null, 'New'],
      ['checklist_item_removed', 'checklist', 'Gone', null],
    ]);
    expect(diffTask(before, after)[0]!.meta).toEqual({ itemId: 'b', text: 'Pay bill' });
    const reordered = task({ checklist: [...(before.checklist as unknown[])].reverse() });
    expect(diffTask(before, reordered)).toEqual([]);
    expect(diffTask(task({ checklist: 'bad' }), task({ checklist: [] }))).toEqual([]);
  });

  it('checklist item without text is recorded with empty text', () => {
    const [e] = diffTask(task(), task({ checklist: [{ id: 'x' }] }));
    expect(e).toMatchObject({ type: 'checklist_item_added', new: '' });
  });

  it('archive and unarchive', () => {
    expect(short(diffTask(task(), task({ archived: true })))).toEqual([
      ['task_archived', 'archived', false, true],
    ]);
    expect(short(diffTask(task({ archived: true }), task()))).toEqual([
      ['task_unarchived', 'archived', true, false],
    ]);
  });

  it('delete / restore: cascade carries the ancestor', () => {
    expect(diffTask(task(), task({ deletedAt: t2, deletedWith: 'P' }))[0]!.meta).toEqual({
      cascadeFrom: 'P',
    });
    expect(diffTask(task({ deletedAt: t2, deletedWith: 'P' }), task())[0]).toMatchObject({
      type: 'task_restored',
      meta: { cascadeFrom: 'P' },
    });
    expect(diffTask(task(), task({ deletedAt: t2 }))[0]!.meta).toBeNull();
  });

  it('due date: set, change, remove, time toggled', () => {
    expect(diffTask(task(), task({ dueAt: t1, dueHasTime: false }))[0]).toMatchObject({
      field: 'dueAt',
      old: null,
      new: t1,
      meta: { oldHasTime: false, newHasTime: false },
    });
    expect(diffTask(task({ dueAt: t1 }), task({ dueAt: t1, dueHasTime: true }))[0]).toMatchObject({
      field: 'dueAt',
      old: t1,
      new: t1,
      meta: { newHasTime: true },
    });
    expect(diffTask(task({ dueAt: t1 }), task({ dueAt: null }))[0]).toMatchObject({
      field: 'dueAt',
      new: null,
    });
    // A time flag without a date is not History.
    expect(diffTask(task(), task({ dueHasTime: true }))).toEqual([]);
    expect(diffTask(task(), task({ startAt: t2 }))[0]).toMatchObject({ field: 'startAt' });
  });

  it('description and parent changes are field_changed; a reverted parent is not', () => {
    expect(short(diffTask(task(), task({ description: 'notes' })))).toEqual([
      ['field_changed', 'description', '', 'notes'],
    ]);
    expect(short(diffTask(task(), task({ parentId: 'P' })))).toEqual([
      ['field_changed', 'parentId', null, 'P'],
    ]);
    expect(
      diffTask(
        task({ parentId: 'X' }),
        task({ parentId: null, serverNote: { code: 'parent_cycle', at: t2 } }),
      ),
    ).toEqual([]);
  });
});

describe('subtaskDrafts (History on the parent)', () => {
  const list = (d: ReturnType<typeof subtaskDrafts>) =>
    d.map((p) => [p.parentId, p.draft.type, (p.draft.meta as { reason: string }).reason]);

  it('created under a parent', () => {
    const d = subtaskDrafts('T', null, task({ parentId: 'P', title: 'Sub' }));
    expect(list(d)).toEqual([['P', 'subtask_added', 'created']]);
    expect(d[0]!.draft).toMatchObject({ old: null, new: 'T', meta: { taskId: 'T', title: 'Sub' } });
    expect(subtaskDrafts('T', null, task())).toEqual([]);
    expect(subtaskDrafts('T', null, task({ parentId: 'T' }))).toEqual([]);
    expect(subtaskDrafts('T', null, task({ parentId: 'P', deletedAt: t1 }))).toEqual([]);
    expect(subtaskDrafts('T', task(), null)).toEqual([]);
  });

  it('reparented: removed from old, added to new', () => {
    expect(list(subtaskDrafts('T', task({ parentId: 'A' }), task({ parentId: 'B' })))).toEqual([
      ['A', 'subtask_removed', 'reparented'],
      ['B', 'subtask_added', 'reparented'],
    ]);
    expect(list(subtaskDrafts('T', task({ parentId: 'A' }), task()))).toEqual([
      ['A', 'subtask_removed', 'reparented'],
    ]);
    expect(
      subtaskDrafts(
        'T',
        task({ parentId: 'A' }),
        task({ parentId: null, serverNote: { code: 'parent_cycle', at: t1 } }),
      ),
    ).toEqual([]);
  });

  it('deleted / restored, except cascades', () => {
    expect(
      list(subtaskDrafts('T', task({ parentId: 'P' }), task({ parentId: 'P', deletedAt: t1 }))),
    ).toEqual([['P', 'subtask_removed', 'deleted']]);
    expect(
      list(subtaskDrafts('T', task({ parentId: 'P', deletedAt: t1 }), task({ parentId: 'P' }))),
    ).toEqual([['P', 'subtask_added', 'restored']]);
    expect(
      subtaskDrafts(
        'T',
        task({ parentId: 'P' }),
        task({ parentId: 'P', deletedAt: t1, deletedWith: 'P' }),
      ),
    ).toEqual([]);
    expect(
      subtaskDrafts(
        'T',
        task({ parentId: 'P', deletedAt: t1, deletedWith: 'P' }),
        task({ parentId: 'P' }),
      ),
    ).toEqual([]);
  });
});
