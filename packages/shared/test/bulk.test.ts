import { describe, expect, it } from 'vitest';
import {
  archiveOrUnarchive,
  buildBulkChange,
  bulkPatch,
  bulkTargetColumn,
  completeOrReopen,
  countAssignees,
  countSkips,
  countSubtasksOf,
  dueAfter,
  defaultColumns,
  INBOX_PUSH_CATEGORY,
  isMergeableInboxType,
  losesSight,
  planBulk,
  planBulkAdd,
  planBulkExport,
  planBulkMove,
  planBulkNudge,
  USER_OWNED_SUBCOLLECTIONS,
  type BulkAction,
  type BulkItem,
  type Recurrence,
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
      creatorId: 'maker',
      archived: false,
      tagIds: [],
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

  it('is for Owners, Members and assignees; a Viewer is told why. Restore is not for assignees', () => {
    const mine = item({ role: 'owner' });
    const assignee = item({ role: null, assigneeIds: ['me'] });
    const viewer = item({ role: 'viewer' });
    const closed = item({ project: { ...project, archived: true } });
    for (const action of ['archive', 'delete'] as const) {
      const plan = planBulk(action, [mine, assignee, viewer, closed], me);
      expect(plan.change).toEqual([mine, assignee]);
      expect(plan.skipped.map((s) => s.reason)).toEqual(['view_only', 'project_archived']);
    }
    const back = planBulk(
      'restore',
      [
        item(gone),
        item({ ...gone, role: 'viewer' }),
        item({ ...gone, role: null, assigneeIds: ['me'] }),
      ],
      me,
    );
    expect(back.change).toHaveLength(1);
    expect(back.skipped.map((s) => s.reason)).toEqual(['view_only', 'view_only']);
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
    expect(INBOX_PUSH_CATEGORY.assigned_tasks).toBe('assignments');
    // As for one task: Inbox only.
    expect(INBOX_PUSH_CATEGORY.unassigned_tasks).toBeNull();
    expect(INBOX_PUSH_CATEGORY.unassigned_self_tasks).toBeNull();
    for (const type of ['status_moved_tasks', 'completed_tasks'] as const) {
      expect(INBOX_PUSH_CATEGORY[type]).toBe('status');
      expect(isMergeableInboxType(type)).toBe(false);
    }
  });
});

describe('Assign, Unassign and Unassign me (KD-59)', () => {
  const write = { pid: 'me', bulkId: 'b', order: 'a1' };
  const lists = {
    add: (ids: string[]) => ({ add: ids }),
    remove: (ids: string[]) => ({ remove: ids }),
  };

  it('Assign is for whoever may edit the task, on tasks that can change', () => {
    const ok = item({ assigneeIds: ['kim'] });
    const has = item({ assigneeIds: ['asha', 'kim'] });
    // KD-77: I am not in the project, but assigned to the task, or to one above it.
    const mine = item({ role: null, assigneeIds: ['me'] });
    const above = item({ role: null, inheritedIds: ['me'] });
    const viewer = item({ role: 'viewer' });
    const archived = item({ archived: true });
    const linked = item({ kind: 'mirror' });
    const full = item({ assigneeIds: Array.from({ length: 10 }, (_, i) => `p${i}`) });
    const plan = planBulk('assign', [ok, has, mine, above, viewer, archived, linked, full], {
      ...me,
      personIds: ['asha'],
    });
    expect(plan.change).toEqual([ok, mine, above]);
    expect(plan.same).toEqual([has]);
    expect(countSkips(plan.skipped)).toEqual([
      { reason: 'view_only', count: 1 },
      { reason: 'archived', count: 1 },
      { reason: 'linked_task', count: 1 },
      { reason: 'too_many_people', count: 1 },
    ]);
    // Before anyone is picked: every task that could get someone.
    expect(planBulk('assign', [ok, has, viewer], me).change).toEqual([ok, has]);
  });

  it('Assign keeps the people already there', () => {
    const patch = bulkPatch(
      'assign',
      item({ assigneeIds: ['kim'] }),
      {
        ...write,
        personIds: ['asha', 'kim'],
      },
      0,
    );
    expect(patch).toMatchObject({
      assigneeIds: ['kim', 'asha'],
      responsibleIds: ['kim', 'asha'],
      bulkId: 'b',
      lastModifiedBy: 'me',
    });
  });

  it('writes only who is added or removed, so someone assigned meanwhile stays', () => {
    const go = (action: BulkAction, assigneeIds: string[]) => {
      const p = bulkPatch(
        action,
        item({ assigneeIds }),
        { ...write, personIds: ['asha'], lists },
        0,
      );
      return [p.assigneeIds, p.responsibleIds];
    };
    expect(go('assign', ['kim'])).toEqual([{ add: ['asha'] }, { add: ['asha'] }]);
    // Until now its creator was responsible; not any more.
    expect(go('assign', [])).toEqual([{ add: ['asha'] }, ['asha']]);
    expect(go('unassign', ['asha', 'kim'])).toEqual([{ remove: ['asha'] }, { remove: ['asha'] }]);
    expect(go('unassign', ['asha'])).toEqual([{ remove: ['asha'] }, ['maker']]);
    expect(() => bulkPatch('assign', item(), write, 0)).toThrow();
  });

  it('Unassign changes the tasks one of the picked people is on', () => {
    const [both, one, none] = [
      item({ assigneeIds: ['asha', 'kim'] }),
      item({ assigneeIds: ['kim'] }),
      item(),
    ];
    const items = [both, one, none];
    expect(planBulk('unassign', items, me).change).toEqual([both, one]);
    const plan = planBulk('unassign', items, { ...me, personIds: ['asha'] });
    expect(plan.change).toEqual([both]);
    expect(plan.same).toEqual([one, none]);
    expect(countAssignees(items.map((i) => i.task))).toEqual([
      { personId: 'kim', count: 2 },
      { personId: 'asha', count: 1 },
    ]);
  });

  it('Unassign me is for every assignee, also a Viewer or someone outside the project', () => {
    const outside = item({ role: null, assigneeIds: ['me', 'kim'] });
    const viewer = item({ role: 'viewer', assigneeIds: ['me'] });
    const notMine = item({ assigneeIds: ['kim'] });
    const archived = item({ assigneeIds: ['me'], archived: true });
    const plan = planBulk('unassign_me', [outside, viewer, notMine, archived], me);
    expect(plan.change).toEqual([outside, viewer]);
    expect(plan.same).toEqual([notMine]);
    expect(plan.skipped.map((s) => s.reason)).toEqual(['archived']);
    expect(bulkPatch('unassign_me', viewer, write, 0)).toMatchObject({
      assigneeIds: [],
      responsibleIds: ['maker'],
      bulkId: 'b',
    });
  });

  it('knows which tasks I no longer see after Unassign me', () => {
    const sees = (o: Overrides) => !losesSight(item(o), 'me');
    expect(sees({ role: null, assigneeIds: ['me'] })).toBe(false);
    expect(sees({ role: 'viewer', assigneeIds: ['me'] })).toBe(true);
    // I made it: with nobody left it comes back to me.
    expect(sees({ role: null, assigneeIds: ['me'], creatorId: 'me' })).toBe(true);
    expect(sees({ role: null, assigneeIds: ['me', 'kim'], creatorId: 'me' })).toBe(false);
  });
});

describe('Due date, Priority and Tags (KD-60)', () => {
  const write = { pid: 'me', bulkId: 'b', order: 'a1', toTime: (ms: number) => ms };
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
  const dated = (day: string) => ({ dueAt: noon(day), dueHasTime: false, dueDate: day });
  const timed = (...at: [number, number, number, number, number]) => ({
    dueAt: new Date(...at).getTime(),
    dueHasTime: true,
    dueDate: null,
  });

  it('is for whoever may edit the task, on tasks that can change', () => {
    const ok = item();
    const mine = item({ role: null, assigneeIds: ['me'] });
    const viewer = item({ role: 'viewer' });
    const archived = item({ archived: true });
    const linked = item({ kind: 'mirror' });
    for (const action of ['due', 'priority', 'tags'] as const) {
      const plan = planBulk(action, [ok, mine, viewer, archived, linked], me);
      expect(plan.change).toEqual([ok, mine]);
      expect(countSkips(plan.skipped)).toEqual([
        { reason: 'view_only', count: 1 },
        { reason: 'archived', count: 1 },
        { reason: 'linked_task', count: 1 },
      ]);
      expect(bulkTargetColumn(action, ok, 'me')).toBeNull();
    }
  });

  it('a repeating task has no due date, so it is skipped, for everyone (KD-86)', () => {
    const recurrence = { freq: 'daily', seriesId: 's' } as Recurrence;
    const repeats = item({ recurrence });
    // Its date has not been taken off yet.
    const dates = item({ ...dated('2026-12-28'), recurrence });
    const plain = item(dated('2026-12-28'));
    const skipped = [repeats, dates].map((i) => ({ item: i, reason: 'repeats' }));
    for (const due of [
      undefined,
      { kind: 'day', day: '2027-01-05' },
      { kind: 'move', days: 1 },
    ] as const) {
      const fields = due ? { due } : {};
      const plan = planBulk('due', [repeats, dates, plain], { ...me, fields });
      expect(plan.change).toEqual([plain]);
      expect(plan.skipped).toEqual(skipped);
    }
    // "No date" is what a repeating task has already.
    const none = planBulk('due', [repeats, dates, plain], {
      ...me,
      fields: { due: { kind: 'clear' } },
    });
    expect([none.change, none.same]).toEqual([[plain], [repeats]]);
    expect(none.skipped).toEqual(skipped.slice(1));
    expect(planBulk('priority', [repeats], me).change).toEqual([repeats]);
  });

  it('a task whose next one exists is changed; only Owners and Members remove its date', () => {
    const spent = {
      ...dated('2026-12-28'),
      recurrence: { freq: 'daily', seriesId: 's', nextTaskId: 's_r1' } as never,
    };
    const ok = item(spent);
    const mine = item({ ...spent, role: null, assigneeIds: ['me'] });
    const plan = planBulk('due', [ok, mine], { ...me, fields: { due: { kind: 'clear' } } });
    expect(plan.change).toEqual([ok]);
    expect(plan.skipped).toEqual([{ item: mine, reason: 'repeats' }]);
    const later = { due: { kind: 'move', days: 1 } } as const;
    expect(planBulk('due', [ok, mine], { ...me, fields: later }).change).toEqual([ok, mine]);
  });

  it('a new day keeps the time of a task that has one; a new time goes on all', () => {
    const at = timed(2026, 11, 28, 17, 30);
    const day = { kind: 'day', day: '2027-01-05' } as const;
    expect(dueAfter(at, day)).toEqual({
      atMs: new Date(2027, 0, 5, 17, 30).getTime(),
      hasTime: true,
      day: null,
    });
    expect(dueAfter(dated('2026-12-28'), day)).toEqual({
      atMs: noon('2027-01-05'),
      hasTime: false,
      day: '2027-01-05',
    });
    const nine = { atMs: new Date(2027, 0, 5, 9, 0).getTime(), hasTime: true, day: null };
    expect(dueAfter(at, { ...day, time: '09:00' })).toEqual(nine);
    expect(dueAfter({ dueAt: null }, { ...day, time: '09:00' })).toEqual(nine);
    expect(() => dueAfter(at, { kind: 'day', day: 'soon' })).toThrow();
    expect(() => dueAfter(at, { ...day, time: '25:00' })).toThrow();
  });

  it('moves by days, over a month and a change of the clocks, each with its own time', () => {
    expect(dueAfter(dated('2026-12-30'), { kind: 'move', days: 3 })?.day).toBe('2027-01-02');
    expect(dueAfter(dated('2027-03-02'), { kind: 'move', days: -2 })?.day).toBe('2027-02-28');
    const moved = dueAfter(timed(2027, 2, 1, 9, 15), { kind: 'move', days: 60 });
    expect(moved?.atMs).toBe(new Date(2027, 2, 61, 9, 15).getTime());
    const none = item();
    const some = item(dated('2026-12-30'));
    const plan = planBulk('due', [none, some], {
      ...me,
      fields: { due: { kind: 'move', days: 1 } },
    });
    expect(plan.change).toEqual([some]);
    expect(plan.skipped).toEqual([{ item: none, reason: 'no_due_date' }]);
  });

  it('removes the date and nothing else', () => {
    const once = item(dated('2026-12-30'));
    const fields = { due: { kind: 'clear' } } as const;
    const plan = planBulk('due', [once, item()], { ...me, fields });
    expect([plan.change, plan.same.length]).toEqual([[once], 1]);
    const patch = bulkPatch('due', once, { ...write, fields }, 0);
    expect(patch).toMatchObject({ dueAt: null, dueDate: null, dueHasTime: false, bulkId: 'b' });
    expect(patch).not.toHaveProperty('recurrence');
  });

  it('leaves tasks that already have the value alone', () => {
    const a = item({ ...dated('2026-12-30'), priority: 'high', tagIds: ['x', 'y'] });
    const same = (action: BulkAction, fields: object) =>
      planBulk(action, [a], { ...me, fields }).same.length === 1;
    expect(same('due', { due: { kind: 'day', day: '2026-12-30' } })).toBe(true);
    expect(same('due', { due: { kind: 'day', day: '2026-12-30', time: '09:00' } })).toBe(false);
    expect(same('priority', { priority: 'high' })).toBe(true);
    expect(same('priority', { priority: null })).toBe(false);
    expect(same('tags', { tags: { add: ['x'], remove: ['z'] } })).toBe(true);
    expect(same('tags', { tags: { add: [], remove: ['y'] } })).toBe(false);
    expect(planBulk('priority', [item()], { ...me, fields: { priority: null } }).same).toHaveLength(
      1,
    );
  });

  it('adds or removes only the picked tags, so one set meanwhile stays', () => {
    const lists = {
      add: (ids: string[]) => ({ add: ids }),
      remove: (ids: string[]) => ({ remove: ids }),
    };
    const go = (add: string[], remove: string[]) =>
      bulkPatch(
        'tags',
        item({ tagIds: ['x', 'y'] }),
        { ...write, lists, fields: { tags: { add, remove } } },
        0,
      ).tagIds;
    expect(go(['z'], [])).toEqual({ add: ['z'] });
    expect(go([], ['x'])).toEqual({ remove: ['x'] });
    // Firestore can't do both to one list in one write.
    expect(go(['z'], ['x'])).toEqual(['y', 'z']);
    const full = item({ tagIds: Array.from({ length: 50 }, (_, i) => `g${i}`) });
    const plan = (add: string[], remove: string[]) =>
      planBulk('tags', [full], { ...me, fields: { tags: { add, remove } } });
    expect(plan(['new'], []).skipped[0]?.reason).toBe('too_many_tags');
    expect(plan(['new'], ['g1']).change).toEqual([full]);
  });

  it('refuses a write without its value', () => {
    for (const action of ['due', 'priority', 'tags'] as const)
      expect(() => bulkPatch(action, item(), write, 0)).toThrow();
  });
});

describe('planBulkNudge (KD-61)', () => {
  const opts = {
    ...me,
    isOnApp: (id: string) => id !== 'dormant',
    nudgedToday: new Set<string>(['again']),
  };

  it('groups the tasks per person, across projects', () => {
    const a = item({ assigneeIds: ['asha', 'me'] });
    const b = item({ projectId: 'Q', assigneeIds: ['asha', 'dormant'] });
    // Not in the project, but assigned to it.
    const c = item({ projectId: 'R', role: null, assigneeIds: ['me', 'kim'] });
    const plan = planBulkNudge([a, b, c], opts);
    expect(plan.change).toEqual([a, b, c]);
    expect([...plan.recipients]).toEqual([
      ['asha', [a, b]],
      ['kim', [c]],
    ]);
    expect([...plan.notOnApp]).toEqual([['dormant', [b]]]);
    expect(plan.skipped).toEqual([]);
  });

  it('says why a task is skipped', () => {
    const on = { assigneeIds: ['asha'] };
    const plan = planBulkNudge(
      [
        item({ ...on, role: 'viewer' }),
        item({ ...on, archived: true }),
        item({ ...on, kind: 'mirror' }),
        item({ ...on, project: { ...project, archived: true } }),
        item({ ...on, ...isDone }),
        item({ assigneeIds: ['me'] }),
        item(all(['me', 'asha'], { asha: 1 })),
        item({ ...on, id: 'again' }),
      ],
      opts,
    );
    expect(plan.change).toEqual([]);
    expect(countSkips(plan.skipped)).toEqual([
      { reason: 'view_only', count: 1 },
      { reason: 'archived', count: 1 },
      { reason: 'linked_task', count: 1 },
      { reason: 'project_archived', count: 1 },
      { reason: 'done', count: 1 },
      { reason: 'nobody_to_nudge', count: 2 },
      { reason: 'nudged_today', count: 1 },
    ]);
  });
});

describe('planBulkMove (KD-62)', () => {
  it('moves what may be edited, and lets subtasks go with their parent', () => {
    const parent = item({ id: 'p' });
    const child = item({ id: 'c', parentId: 'p', ancestorIds: ['p'] });
    const deep = item({ id: 'd', parentId: 'x', ancestorIds: ['p', 'x'] });
    const lone = item({ id: 'l', parentId: 'other', ancestorIds: ['other'] });
    const plan = planBulkMove([child, parent, deep, lone], { pid: 'me' });
    expect(plan.change).toEqual([parent, lone]);
    expect(plan.withParent).toEqual([child, deep]);
    expect(plan.skipped).toEqual([]);
  });

  it('says why a task is skipped; its subtask then moves by itself', () => {
    const archived = item({ id: 'p', archived: true });
    const child = item({ id: 'c', parentId: 'p', ancestorIds: ['p'] });
    const plan = planBulkMove(
      [
        archived,
        child,
        item({ id: 'v', role: 'viewer' }),
        item({ id: 'm', kind: 'mirror' }),
        item({ id: 'a', role: null, assigneeIds: ['me'] }),
      ],
      { pid: 'me' },
    );
    expect(plan.change).toEqual([child]);
    expect(countSkips(plan.skipped)).toEqual([
      { reason: 'view_only', count: 1 },
      { reason: 'archived', count: 1 },
      { reason: 'linked_task', count: 1 },
      { reason: 'members_only', count: 1 },
    ]);
  });
});

describe('planBulkAdd (KD-63)', () => {
  it('seeing a task is enough; a Linked task and what is archived are skipped', () => {
    const mine = item({ role: null, assigneeIds: ['me'] });
    const seen = item({ role: 'viewer' });
    const skipped = [
      item({ kind: 'mirror' }),
      item({ archived: true }),
      item({ project: { ...project, archived: true } }),
    ];
    for (const action of ['copy', 'link'] as const) {
      const plan = planBulkAdd(action, [mine, seen, ...skipped], me);
      expect(plan.change).toEqual([mine, seen]);
      expect(countSkips(plan.skipped)).toEqual([
        { reason: 'archived', count: 1 },
        { reason: 'linked_task', count: 1 },
        { reason: 'project_archived', count: 1 },
      ]);
    }
  });

  it('a task seen only through one above it can be copied, not shown elsewhere', () => {
    const below = item({ role: null, responsibleIds: ['maker'] });
    expect(planBulkAdd('copy', [below], me).change).toEqual([below]);
    expect(planBulkAdd('link', [below], me).skipped).toEqual([
      { item: below, reason: 'view_only' },
    ]);
  });

  it('subtasks go with their parent only when copies take them along', () => {
    const parent = item({ id: 'p' });
    const child = item({ id: 'c', parentId: 'p', ancestorIds: ['p'] });
    const together = planBulkAdd('copy', [child, parent], { ...me, together: true });
    expect(together.change).toEqual([parent]);
    expect(together.withParent).toEqual([child]);
    expect(planBulkAdd('copy', [child, parent], me).change).toEqual([child, parent]);
  });
});

describe('planBulkExport (KD-64)', () => {
  it('takes every task that can be seen, archived ones too, but no Linked task', () => {
    const items = [
      item({ role: 'viewer' }),
      item({ role: null, assigneeIds: [] }),
      item({ archived: true }),
      item({ project: { ...project, archived: true } }),
    ];
    const linked = item({ kind: 'mirror' });
    const plan = planBulkExport([...items, linked], me);
    expect(plan.change).toEqual(items);
    expect(plan.skipped).toEqual([{ item: linked, reason: 'linked_task' }]);
  });
});
