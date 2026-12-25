import { describe, expect, it } from 'vitest';
import {
  archiveOrUnarchive,
  buildBulkChange,
  bulkPatch,
  bulkTargetColumn,
  completeOrReopen,
  countSkips,
  countSubtasksOf,
  defaultColumns,
  INBOX_PUSH_CATEGORY,
  isMergeableInboxType,
  planBulk,
  USER_OWNED_SUBCOLLECTIONS,
  type BulkAction,
  type BulkItem,
} from '../src';

const project = { columns: defaultColumns() };
const [todo, doing, done] = ['open', 'in_progress', 'done'].map(
  (c) => project.columns.find((x) => x.category === c)!.id,
) as [string, string, string];

type Overrides = Partial<BulkItem['task']> & Partial<Pick<BulkItem, 'role' | 'project'>>;
let n = 0;
function item({ role = 'member', project: p = project, ...task }: Overrides = {}): BulkItem {
  n += 1;
  return {
    role,
    project: p,
    task: {
      id: `t${n}`,
      projectId: 'P',
      kind: 'task',
      columnId: todo,
      statusCategory: 'open',
      completion: { mode: 'any', doneBy: {} },
      assigneeIds: [],
      responsibleIds: [],
      archived: false,
      ...task,
    },
  };
}
const isDone = { columnId: done, statusCategory: 'done' } as const;
const all = (assigneeIds: string[], doneBy: Record<string, unknown> = {}) => ({
  assigneeIds,
  completion: { mode: 'all' as const, doneBy },
});
const me = { pid: 'me' };

describe('planBulk', () => {
  it('changes what the viewer may change and says why the rest is skipped', () => {
    const ok = item();
    const mine = item({ role: null, assigneeIds: ['me'] });
    const viewer = item({ role: 'viewer' });
    const unknown = item({ project: null });
    const archived = item({ archived: true });
    const closed = item({ project: { ...project, archived: true } });
    const linked = item({ kind: 'mirror' });
    const plan = planBulk('complete', [ok, mine, viewer, unknown, archived, closed, linked], me);
    expect(plan.change).toEqual([ok, mine]);
    expect(plan.skipped.map((s) => s.reason)).toEqual([
      'view_only',
      'view_only',
      'archived',
      'project_archived',
      'linked_task',
    ]);
    expect(countSkips(plan.skipped)).toEqual([
      { reason: 'view_only', count: 2 },
      { reason: 'archived', count: 1 },
      { reason: 'linked_task', count: 1 },
      { reason: 'project_archived', count: 1 },
    ]);
  });

  it('leaves tasks that are already so alone, without calling them skipped', () => {
    const there = item({ role: 'viewer', columnId: doing, statusCategory: 'in_progress' });
    expect(planBulk('status', [there], { ...me, columnId: doing })).toMatchObject({
      change: [],
      same: [there],
      skipped: [],
    });
    expect(planBulk('complete', [item(isDone)], me).same).toHaveLength(1);
    expect(planBulk('reopen', [item()], me).same).toHaveLength(1);
  });

  it('marks only your part when everyone has to complete a task', () => {
    const part = item(all(['me', 'bob']));
    const last = item(all(['me', 'bob'], { bob: 1 }));
    const already = item(all(['me', 'bob'], { me: 1 }));
    const notMine = item(all(['ann', 'bob']));
    const plan = planBulk('complete', [part, last, already, notMine], me);
    expect(plan.change).toEqual([part, last]);
    expect(plan.same).toEqual([already]);
    expect(plan.skipped).toEqual([{ item: notMine, reason: 'not_your_part' }]);
    expect(bulkTargetColumn('complete', part, 'me')).toBeNull();
    expect(bulkTargetColumn('complete', last, 'me')).toBe(done);
  });

  it('names the tasks to ask about before completing', () => {
    const blocked = item({ openBlockerCount: 1 });
    const everyone = item(all(['me', 'bob']));
    expect(planBulk('complete', [blocked, everyone], me)).toMatchObject({
      blocked: [blocked],
      forEveryone: [],
    });
    const toDone = planBulk('status', [blocked, everyone], { ...me, columnId: done });
    expect(toDone).toMatchObject({ blocked: [blocked], forEveryone: [everyone] });
    const toDoing = planBulk('status', [blocked, everyone], { ...me, columnId: doing });
    expect(toDoing).toMatchObject({ blocked: [], forEveryone: [] });
  });

  it('places a live Linked task only in a Status of its original’s type', () => {
    const linked = item({
      kind: 'mirror',
      linkState: 'live',
      snapshot: { statusCategory: 'open' } as NonNullable<BulkItem['task']['snapshot']>,
      columnId: 'other',
    });
    expect(planBulk('status', [linked], { ...me, columnId: todo }).change).toHaveLength(1);
    expect(planBulk('status', [linked], { ...me, columnId: done }).skipped[0]?.reason).toBe(
      'linked_task',
    );
    // Assigned to nobody of its own: a Viewer can't place it.
    expect(
      planBulk('status', [{ ...linked, role: 'viewer' }], { ...me, columnId: todo }).skipped[0]
        ?.reason,
    ).toBe('view_only');
  });

  it('offers Reopen only when everything is done', () => {
    const [a, b] = [item(isDone).task, item().task];
    expect(completeOrReopen([a, a])).toBe('reopen');
    expect(completeOrReopen([a, b])).toBe('complete');
    expect(completeOrReopen([])).toBe('complete');
  });
});

describe('planBulk: Archive, Delete, Restore', () => {
  const gone = { deletedAt: 1 as unknown as null };

  it('is for Owners and Members; an assignee or a Viewer is told why', () => {
    const mine = item({ role: 'owner' });
    const assignee = item({ role: null, assigneeIds: ['me'] });
    const viewer = item({ role: 'viewer' });
    const closed = item({ project: { ...project, archived: true } });
    for (const action of ['archive', 'delete'] as const) {
      const plan = planBulk(action, [mine, assignee, viewer, closed], me);
      expect(plan.change).toEqual([mine]);
      expect(plan.skipped.map((s) => s.reason)).toEqual([
        'view_only',
        'view_only',
        'project_archived',
      ]);
    }
    const back = planBulk('restore', [item(gone), item({ ...gone, role: 'viewer' })], me);
    expect(back.change).toHaveLength(1);
    expect(back.skipped.map((s) => s.reason)).toEqual(['view_only']);
  });

  it('includes Linked tasks, and deletes archived tasks too', () => {
    const linked = item({ kind: 'mirror' });
    const archived = item({ archived: true });
    expect(planBulk('archive', [linked, archived], me)).toMatchObject({
      change: [linked],
      same: [archived],
      skipped: [],
    });
    expect(planBulk('unarchive', [linked, archived], me)).toMatchObject({
      change: [archived],
      same: [linked],
    });
    expect(planBulk('delete', [linked, archived], me).change).toEqual([linked, archived]);
  });

  it('counts what someone else already deleted or restored as done', () => {
    expect(planBulk('delete', [item(gone)], me).same).toHaveLength(1);
    expect(planBulk('restore', [item()], me).same).toHaveLength(1);
  });

  it('leaves a subtask to its parent when both are deleted', () => {
    const parent = item();
    const child = item({ parentId: parent.task.id });
    const grandchild = item({ parentId: child.task.id, ancestorIds: [parent.task.id] });
    const elsewhere = item({ projectId: 'Q', parentId: parent.task.id });
    const plan = planBulk('delete', [child, grandchild, parent, elsewhere], me);
    expect(plan.change).toEqual([parent, elsewhere]);
    expect(plan.withParent).toEqual([child, grandchild]);
    expect(plan.skipped).toEqual([]);
    // Without its parent it is deleted itself; archiving takes no subtasks along.
    expect(planBulk('delete', [child], me).change).toEqual([child]);
    expect(planBulk('archive', [parent, child], me).change).toHaveLength(2);

    const all = [parent, child, grandchild, elsewhere].map((i) => i.task);
    expect(countSubtasksOf([parent.task], all)).toBe(2);
    expect(countSubtasksOf([child.task], all)).toBe(1);
    expect(countSubtasksOf([grandchild.task], all)).toBe(0);
  });

  it('offers Unarchive only when everything is archived', () => {
    const [a, b] = [item({ archived: true }).task, item().task];
    expect(archiveOrUnarchive([a, a])).toBe('unarchive');
    expect(archiveOrUnarchive([a, b])).toBe('archive');
    expect(archiveOrUnarchive([])).toBe('archive');
  });
});

describe('bulkPatch', () => {
  const write = { pid: 'me', bulkId: 'b1', order: 'a5' };

  it('writes what the single action writes, plus bulkId', () => {
    expect(bulkPatch('status', item(), { ...write, columnId: doing }, 0)).toEqual({
      columnId: doing,
      statusCategory: 'in_progress',
      order: 'a5',
      lastModifiedBy: 'me',
      updatedAt: 0,
      bulkId: 'b1',
    });
    expect(bulkPatch('complete', item(), write, 0)).toMatchObject({
      columnId: done,
      'completion.doneBy.me': 0,
      bulkId: 'b1',
    });
    expect(bulkPatch('complete', item(all(['me', 'bob'])), write, 0)).toEqual({
      'completion.doneBy.me': 0,
      lastModifiedBy: 'me',
      updatedAt: 0,
      bulkId: 'b1',
    });
  });

  it('reopens, keeping other people’s parts', () => {
    expect(bulkPatch('reopen', item(isDone), write, 0)).toMatchObject({
      columnId: todo,
      'completion.doneBy': {},
    });
    const shared = item({ ...isDone, ...all(['me', 'bob'], { me: 1, bob: 1 }) });
    expect(bulkPatch('reopen', shared, write, 0)).toMatchObject({
      columnId: doing,
      'completion.doneBy': { bob: 1 },
    });
    expect(bulkTargetColumn('reopen', shared, 'me')).toBe(doing);
  });

  it('archives, deletes and restores without moving the task', () => {
    const by = { lastModifiedBy: 'me', updatedAt: 0, bulkId: 'b1' };
    const patch = (action: BulkAction) => bulkPatch(action, item(isDone), write, 0);
    expect(patch('archive')).toEqual({ archived: true, ...by });
    expect(patch('unarchive')).toEqual({ archived: false, ...by });
    expect(patch('delete')).toEqual({ deletedAt: 0, ...by });
    expect(patch('restore')).toEqual({ deletedAt: null, deletedWith: null, ...by });
    expect(bulkTargetColumn('delete', item(isDone), 'me')).toBeNull();
  });

  it('refuses a write without a Status or a usable id', () => {
    expect(() => bulkPatch('status', item(), write, 0)).toThrow();
    expect(() => bulkPatch('complete', item(), { ...write, bulkId: 'x'.repeat(101) })).toThrow();
  });
});

describe('the bulk change record', () => {
  it('starts open with at least one task', () => {
    expect(buildBulkChange({ action: 'status', expected: 1240 }, 0)).toEqual({
      action: 'status',
      expected: 1240,
      state: 'open',
      createdAt: 0,
      updatedAt: 0,
    });
    expect(() => buildBulkChange({ action: 'status', expected: 0 })).toThrow();
  });

  it('is deleted with the account; its rows are pushed as Status changes and never merge', () => {
    expect(USER_OWNED_SUBCOLLECTIONS).toContain('bulkChanges');
    for (const type of ['status_moved_tasks', 'completed_tasks'] as const) {
      expect(INBOX_PUSH_CATEGORY[type]).toBe('status');
      expect(isMergeableInboxType(type)).toBe(false);
    }
  });
});
