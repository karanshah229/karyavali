import { describe, expect, it } from 'vitest';
import {
  addChecklistItem,
  addColumn,
  buildNewProject,
  buildNewTask,
  buildPin,
  completeTask,
  ContractError,
  defaultColumns,
  defaultMoveTarget,
  deleteColumn,
  deleteTag,
  editChecklistItem,
  editTask,
  isValidOrderKey,
  moveChecklistItem,
  moveColumn,
  moveTask,
  paths,
  pinId,
  removeChecklistItem,
  reopenTask,
  reorderTask,
  replaceServerTime,
  restoreTask,
  SERVER_TIME,
  setChecklistItemDone,
  setProjectArchived,
  setTaskArchived,
  setTaskParent,
  softDeleteTask,
  sortColumns,
  updateColumn,
  updateProjectSettings,
  upsertTag,
  type Column,
} from '../src/index';

const NOW = 'NOW';
const project = { columns: defaultColumns(), defaultCompletionMode: 'any' as const, tags: {} };

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof ContractError) return `${e.field}:${e.code}`;
    throw e;
  }
  return 'ok';
}

describe('server time marker', () => {
  it('builders default to SERVER_TIME and replaceServerTime swaps it deeply', () => {
    const t = buildNewTask({ project, title: 'A', columnId: 'done', order: 'a0', creatorId: 'p' });
    expect(t.createdAt).toBe(SERVER_TIME);
    const r = replaceServerTime(t, 'ST');
    expect(r.createdAt).toBe('ST');
    expect(r.updatedAt).toBe('ST');
    expect(r.completion.doneBy.p).toBe('ST');
    expect(r.title).toBe('A');
    const d = new Date(0);
    expect(replaceServerTime({ d, a: [SERVER_TIME] }, 1)).toEqual({ d, a: [1] });
    expect(replaceServerTime({ d }, 1).d).toBe(d);
  });
});

describe('buildNewProject', () => {
  it('builds project + owner member with defaults', () => {
    const { project: p, ownerMember } = buildNewProject(
      { name: ' Home setup ', key: 'HS', ownerId: 'alice', color: 'teal' },
      NOW,
    );
    expect(p).toEqual({
      name: 'Home setup',
      description: null,
      color: 'teal',
      avatar: null,
      key: 'HS',
      nextNumber: 1,
      ownerId: 'alice',
      memberIds: ['alice'],
      columns: defaultColumns(),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      createdAt: NOW,
      updatedAt: NOW,
      lastModifiedBy: 'alice',
    });
    expect(ownerMember).toEqual({
      role: 'owner',
      state: 'active',
      addedBy: 'alice',
      addedAt: NOW,
      via: 'creator',
    });
  });
  it("names the default statuses in the creator's language (D16)", () => {
    expect(defaultColumns().map((c) => c.name)).toEqual(['To do', 'In progress', 'Done']);
    expect(defaultColumns('de').map((c) => c.name)).toEqual(['Offen', 'In Arbeit', 'Erledigt']);
    expect(defaultColumns('fr').map((c) => c.name)).toEqual(['À faire', 'En cours', 'Terminée']);
    expect(defaultColumns('hi').map((c) => c.name)).toEqual(['करना है', 'चल रहा है', 'हो गया']);
    expect(defaultColumns('hi').map((c) => c.id)).toEqual(['todo', 'doing', 'done']);
    const { project: p } = buildNewProject(
      { name: 'Haus', key: 'HAUS', ownerId: 'alice', locale: 'de' },
      NOW,
    );
    expect(p.columns).toEqual(defaultColumns('de'));
  });
  it('validates name, key, description, owner', () => {
    const base = { name: 'Home', key: 'HOME', ownerId: 'a' };
    expect(code(() => buildNewProject({ ...base, name: '' }))).toBe('name:required');
    expect(code(() => buildNewProject({ ...base, key: 'h' }))).toBe('key:key_length');
    expect(code(() => buildNewProject({ ...base, keysInUse: ['HOME'] }))).toBe('key:key_taken');
    expect(code(() => buildNewProject({ ...base, description: 'x'.repeat(300) }))).toBe(
      'description:too_long',
    );
    expect(code(() => buildNewProject({ ...base, ownerId: '' }))).toBe('ownerId:required');
    expect(
      buildNewProject({ ...base, defaultCompletionMode: 'all', description: ' d ' }).project,
    ).toMatchObject({ defaultCompletionMode: 'all', description: 'd' });
  });
});

describe('project settings', () => {
  it('writes only given fields, stamped', () => {
    expect(updateProjectSettings('a', { name: ' New ', key: 'NEW' }, NOW)).toEqual({
      name: 'New',
      key: 'NEW',
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(
      updateProjectSettings(
        'a',
        { description: '', color: null, avatar: '🏠', defaultCompletionMode: 'all' },
        NOW,
      ),
    ).toEqual({
      description: null,
      color: null,
      avatar: '🏠',
      defaultCompletionMode: 'all',
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(code(() => updateProjectSettings('a', { key: 'ME', keysInUse: ['ME'] }))).toBe(
      'key:key_taken',
    );
    expect(code(() => updateProjectSettings('a', { name: '' }))).toBe('name:required');
    expect(code(() => updateProjectSettings('a', { description: 'x'.repeat(281) }))).toBe(
      'description:too_long',
    );
    expect(code(() => updateProjectSettings('', {}))).toBe('lastModifiedBy:required');
    expect(setProjectArchived('a', true, NOW)).toEqual({
      archived: true,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
  });
});

describe('statuses', () => {
  const cols = (p: Record<string, unknown>) => sortColumns(p.columns as Column[]);
  it('adds a status at the end or after another', () => {
    const end = addColumn(project, { id: 'rev', name: 'Review', category: 'in_progress' }, 'a');
    expect(cols(end).map((c) => c.id)).toEqual(['todo', 'doing', 'done', 'rev']);
    const mid = addColumn(
      project,
      { id: 'rev', name: ' Review ', category: 'in_progress' },
      'a',
      'doing',
    );
    expect(cols(mid).map((c) => c.id)).toEqual(['todo', 'doing', 'rev', 'done']);
    expect(cols(mid).find((c) => c.id === 'rev')?.name).toBe('Review');
    expect(cols(mid).every((c) => isValidOrderKey(c.order))).toBe(true);
    const first = addColumn(
      project,
      { id: 'idea', name: 'Ideas', category: 'open', first: true },
      'a',
      'doing',
    );
    expect(cols(first).map((c) => c.id)).toEqual(['idea', 'todo', 'doing', 'done']);
    expect(cols(first)[0]).not.toHaveProperty('first');
    expect(code(() => addColumn(project, { id: 'todo', name: 'X', category: 'open' }, 'a'))).toBe(
      'id:duplicate_id',
    );
    expect(
      code(() => addColumn(project, { id: 'x', name: 'X', category: 'open' }, 'a', 'nope')),
    ).toBe('afterColumnId:unknown_column');
    expect(code(() => addColumn(project, { id: 'x', name: '', category: 'open' }, 'a'))).toBe(
      'name:required',
    );
  });
  it('renames and retypes, keeping the type rules', () => {
    const p = updateColumn(project, 'doing', { name: 'Busy', category: 'done' }, 'a', NOW);
    expect(cols(p)[1]).toMatchObject({ id: 'doing', name: 'Busy', category: 'done' });
    expect(p.lastModifiedBy).toBe('a');
    expect(code(() => updateColumn(project, 'done', { category: 'open' }, 'a'))).toBe(
      'category:last_of_category',
    );
    expect(code(() => updateColumn(project, 'nope', { name: 'X' }, 'a'))).toBe(
      'columnId:unknown_column',
    );
    expect(code(() => updateColumn(project, 'doing', { name: '' }, 'a'))).toBe('name:required');
  });
  it('places a status first or after another without changing any type (D5)', () => {
    const ids = (p: Record<string, unknown>) => cols(p).map((c) => c.id);
    const first = updateColumn(project, 'done', { afterColumnId: null }, 'a');
    expect(ids(first)).toEqual(['done', 'todo', 'doing']);
    expect(cols(first).map((c) => c.category)).toEqual(['done', 'open', 'in_progress']);
    expect(ids(updateColumn(project, 'todo', { afterColumnId: 'done' }, 'a'))).toEqual([
      'doing',
      'done',
      'todo',
    ]);
    const same = updateColumn(project, 'doing', { afterColumnId: 'todo', name: 'Busy' }, 'a');
    expect(cols(same)[1]).toMatchObject({ id: 'doing', name: 'Busy', order: 'a1' });
    expect(cols(same).every((c) => isValidOrderKey(c.order))).toBe(true);
    expect(code(() => updateColumn(project, 'doing', { afterColumnId: 'nope' }, 'a'))).toBe(
      'afterColumnId:unknown_column',
    );
  });
  it('moves left and right; no-op at the edges', () => {
    expect(cols(moveColumn(project, 'done', 'left', 'a')).map((c) => c.id)).toEqual([
      'todo',
      'done',
      'doing',
    ]);
    expect(cols(moveColumn(project, 'todo', 'right', 'a')).map((c) => c.id)).toEqual([
      'doing',
      'todo',
      'done',
    ]);
    expect(cols(moveColumn(project, 'doing', 'left', 'a')).map((c) => c.id)).toEqual([
      'doing',
      'todo',
      'done',
    ]);
    expect(cols(moveColumn(project, 'todo', 'left', 'a')).map((c) => c.id)).toEqual([
      'todo',
      'doing',
      'done',
    ]);
    expect(code(() => moveColumn(project, 'nope', 'left', 'a'))).toBe('columnId:unknown_column');
  });
  it('deletes with a move instruction for the Function', () => {
    const p = deleteColumn(project, 'doing', 'todo', 'a', NOW);
    expect(cols(p).map((c) => c.id)).toEqual(['todo', 'done']);
    expect(p.columnMoves).toEqual({ doing: 'todo' });
    expect(code(() => deleteColumn(project, 'todo', 'doing', 'a'))).toBe(
      'columnId:last_of_category',
    );
    expect(code(() => deleteColumn(project, 'doing', 'doing', 'a'))).toBe(
      'moveToColumnId:same_column',
    );
    expect(code(() => deleteColumn(project, 'doing', 'zz', 'a'))).toBe(
      'moveToColumnId:unknown_column',
    );
    expect(defaultMoveTarget(project, 'doing')).toBe('todo');
    expect(defaultMoveTarget(project, 'todo')).toBe('doing');
    expect(defaultMoveTarget(project, 'zz')).toBeNull();
  });
});

describe('tags', () => {
  it('upserts with a field path and deletes by rewriting the map', () => {
    expect(upsertTag(project, 't1', { name: ' Urgent ', color: 'red' }, 'a', NOW)).toEqual({
      'tags.t1': { name: 'Urgent', color: 'red' },
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(code(() => upsertTag(project, '', { name: 'X', color: 'red' }, 'a'))).toBe(
      'tagId:required',
    );
    expect(code(() => upsertTag(project, 't', { name: '', color: 'red' }, 'a'))).toBe(
      'name:required',
    );
    const full = {
      tags: Object.fromEntries(
        Array.from({ length: 100 }, (_, i) => [`t${i}`, { name: 'x', color: 'c' }]),
      ),
    };
    expect(code(() => upsertTag(full, 'new', { name: 'X', color: 'c' }, 'a'))).toBe(
      'tags:too_many',
    );
    expect(code(() => upsertTag(full, 't1', { name: 'X', color: 'c' }, 'a'))).toBe('ok');
    const p = { tags: { a: { name: 'A', color: 'r' }, b: { name: 'B', color: 'g' } } };
    expect(deleteTag(p, 'a', 'o', NOW).tags).toEqual({ b: { name: 'B', color: 'g' } });
    expect(p.tags.a).toBeDefined();
  });
});

describe('buildNewTask', () => {
  it('builds every required field', () => {
    const t = buildNewTask(
      { project, title: ' Buy milk ', columnId: 'doing', order: 'a0', creatorId: 'bob' },
      NOW,
    );
    expect(t).toEqual({
      kind: 'task',
      title: 'Buy milk',
      description: '',
      columnId: 'doing',
      statusCategory: 'in_progress',
      order: 'a0',
      priority: null,
      tagIds: [],
      assigneeIds: [],
      responsibleIds: ['bob'],
      completion: { mode: 'any', doneBy: {} },
      creatorId: 'bob',
      startAt: null,
      startHasTime: false,
      startDate: null,
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
      parentId: null,
      ancestorIds: [],
      checklist: [],
      archived: false,
      deletedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      lastModifiedBy: 'bob',
    });
    expect('number' in t).toBe(false);
  });
  it('subtask, assignees, dates, checklist, done column', () => {
    const t = buildNewTask(
      {
        project: { columns: project.columns, defaultCompletionMode: 'all' },
        title: 'Sub',
        columnId: 'done',
        order: 'a1',
        creatorId: 'bob',
        assigneeIds: ['c', 'c', 'd'],
        tagIds: ['x'],
        priority: 'high',
        dueAt: 'D',
        dueHasTime: true,
        startAt: 'S',
        checklist: [{ id: 'i', text: ' a ', done: true }],
        parent: { id: 'P2', ancestorIds: ['P1'] },
      },
      NOW,
    );
    expect(t).toMatchObject({
      statusCategory: 'done',
      assigneeIds: ['c', 'd'],
      responsibleIds: ['c', 'd'],
      priority: 'high',
      dueAt: 'D',
      dueHasTime: true,
      startAt: 'S',
      startHasTime: false,
      checklist: [{ id: 'i', text: 'a', done: true }],
      parentId: 'P2',
      ancestorIds: ['P1', 'P2'],
      completion: { mode: 'all', doneBy: { bob: NOW } },
    });
    expect(
      buildNewTask({
        project,
        title: 'x',
        columnId: 'todo',
        order: 'a',
        creatorId: 'b',
        parent: { id: 'P' },
        completionMode: 'all',
      }),
    ).toMatchObject({ ancestorIds: ['P'], completion: { mode: 'all' } });
  });
  it('names the people assigned above a subtask (KD-77); no field when there are none', () => {
    const make = (parent?: Parameters<typeof buildNewTask>[0]['parent']) =>
      buildNewTask({
        project,
        title: 'x',
        columnId: 'todo',
        order: 'a',
        creatorId: 'b',
        assigneeIds: ['own'],
        ...(parent ? { parent } : {}),
      });
    expect(
      make({ id: 'P', assigneeIds: ['z', 'a'], inheritedIds: ['m', 'a'] }).inheritedIds,
    ).toEqual(['a', 'm', 'z']);
    expect(make({ id: 'P', assigneeIds: [] })).not.toHaveProperty('inheritedIds');
    expect(make()).not.toHaveProperty('inheritedIds');
  });
  it('rejects invalid input', () => {
    const base = { project, title: 'x', columnId: 'todo', order: 'a0', creatorId: 'b' };
    expect(code(() => buildNewTask({ ...base, title: '' }))).toBe('title:required');
    expect(code(() => buildNewTask({ ...base, columnId: 'zz' }))).toBe('columnId:unknown_column');
    expect(code(() => buildNewTask({ ...base, order: '' }))).toBe('order:required');
    expect(code(() => buildNewTask({ ...base, creatorId: '' }))).toBe('creatorId:required');
    expect(code(() => buildNewTask({ ...base, priority: 'critical' as 'high' }))).toBe(
      'priority:invalid',
    );
    expect(code(() => buildNewTask({ ...base, description: 'x'.repeat(10_001) }))).toBe(
      'description:too_long',
    );
    expect(
      code(() =>
        buildNewTask({ ...base, assigneeIds: Array.from({ length: 51 }, (_, i) => `p${i}`) }),
      ),
    ).toBe('assigneeIds:too_many');
    expect(
      code(() => buildNewTask({ ...base, checklist: [{ id: 'i', text: '', done: false }] })),
    ).toBe('checklist:required');
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `${i}`, text: 'x', done: false }));
    expect(code(() => buildNewTask({ ...base, checklist: many }))).toBe('checklist:too_many');
  });
});

describe('task updates', () => {
  it('editTask writes only given fields and keeps hasTime consistent', () => {
    expect(
      editTask('a', { title: ' T ', priority: null, tagIds: ['x', 'x'], description: 'd' }, NOW),
    ).toEqual({
      title: 'T',
      priority: null,
      tagIds: ['x'],
      description: 'd',
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(editTask('a', { dueAt: null, dueHasTime: true }, NOW)).toMatchObject({
      dueAt: null,
      dueHasTime: false,
    });
    expect(editTask('a', { dueAt: 'D', dueHasTime: true }, NOW)).toMatchObject({
      dueAt: 'D',
      dueHasTime: true,
    });
    expect(editTask('a', { dueHasTime: true, startHasTime: false }, NOW)).toMatchObject({
      dueHasTime: true,
      startHasTime: false,
    });
    expect(editTask('a', { startAt: 'S', completionMode: 'all' }, NOW)).toMatchObject({
      startAt: 'S',
      startHasTime: false,
      'completion.mode': 'all',
    });
    expect(code(() => editTask('a', { title: 'a\nb' }))).toBe('title:newline');
    expect(code(() => editTask('a', { description: 'x'.repeat(10_001) }))).toBe(
      'description:too_long',
    );
    expect(code(() => editTask('a', { priority: 'p' as 'low' }))).toBe('priority:invalid');
  });

  const open = {
    statusCategory: 'open' as const,
    completion: { mode: 'any' as const, doneBy: {} },
  };
  const done = {
    statusCategory: 'done' as const,
    completion: { mode: 'any' as const, doneBy: { x: 1, me: 1 } },
  };

  it('moveTask derives category and syncs completion', () => {
    expect(
      moveTask(
        {
          project,
          task: { ...open, assigneeIds: [] },
          columnId: 'doing',
          order: 'b',
          actorId: 'me',
        },
        NOW,
      ),
    ).toEqual({
      columnId: 'doing',
      statusCategory: 'in_progress',
      order: 'b',
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
    expect(
      moveTask(
        {
          project,
          task: { ...open, assigneeIds: [] },
          columnId: 'done',
          order: 'b',
          actorId: 'me',
        },
        NOW,
      ),
    ).toMatchObject({ statusCategory: 'done', 'completion.doneBy.me': NOW });
    expect(
      moveTask({
        project,
        task: { ...done, assigneeIds: [] },
        columnId: 'todo',
        order: 'b',
        actorId: 'me',
      }),
    ).toMatchObject({ statusCategory: 'open', 'completion.doneBy': {} });
    expect(
      moveTask({
        project,
        task: { ...done, assigneeIds: [] },
        columnId: 'todo',
        order: 'b',
        actorId: 'me',
        onlyOwnCompletion: true,
      }),
    ).toMatchObject({ 'completion.doneBy': { x: 1 } });
    expect(
      code(() =>
        moveTask({
          project,
          task: { ...open, assigneeIds: [] },
          columnId: 'z',
          order: 'b',
          actorId: 'me',
        }),
      ),
    ).toBe('columnId:unknown_column');
    expect(
      code(() =>
        moveTask({
          project,
          task: { ...open, assigneeIds: [] },
          columnId: 'todo',
          order: '',
          actorId: 'me',
        }),
      ),
    ).toBe('order:required');
  });

  it('reorderTask, archive, delete, restore', () => {
    expect(reorderTask('a', 'c', NOW)).toEqual({ order: 'c', lastModifiedBy: 'a', updatedAt: NOW });
    expect(code(() => reorderTask('a', ''))).toBe('order:required');
    expect(setTaskArchived('a', true, NOW)).toEqual({
      archived: true,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(softDeleteTask('a', NOW)).toEqual({
      deletedAt: NOW,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(restoreTask('a', NOW)).toEqual({
      deletedAt: null,
      deletedWith: null,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
  });

  it('completeTask moves to Done only when complete', () => {
    expect(
      completeTask({ project, task: { ...open, assigneeIds: [] }, actorId: 'me', order: 'z' }, NOW),
    ).toEqual({
      columnId: 'done',
      statusCategory: 'done',
      order: 'z',
      'completion.doneBy.me': NOW,
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
    const all = {
      statusCategory: 'open' as const,
      completion: { mode: 'all' as const, doneBy: {} },
      assigneeIds: ['me', 'you'],
    };
    expect(completeTask({ project, task: all, actorId: 'me', order: 'z' }, NOW)).toEqual({
      'completion.doneBy.me': NOW,
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
  });

  it('reopenTask goes to the first Not started status', () => {
    expect(
      reopenTask({ project, task: { ...done, assigneeIds: [] }, actorId: 'me', order: 'a' }, 1),
    ).toMatchObject({ columnId: 'todo', statusCategory: 'open', 'completion.doneBy': {} });
    expect(
      reopenTask({
        project,
        task: { ...done, assigneeIds: [] },
        actorId: 'me',
        order: 'a',
        onlyOwnCompletion: true,
      }),
    ).toMatchObject({ 'completion.doneBy': { x: 1 } });
    expect(
      code(() =>
        reopenTask({
          project: { columns: project.columns.filter((c) => c.category !== 'open') },
          task: { ...done, assigneeIds: [] },
          actorId: 'me',
          order: 'a',
        }),
      ),
    ).toBe('columns:no_open_status');
  });

  it('setTaskParent computes ancestors and rejects cycles', () => {
    expect(setTaskParent('T', { id: 'P', ancestorIds: ['G'] }, 'a', NOW)).toEqual({
      parentId: 'P',
      ancestorIds: ['G', 'P'],
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(setTaskParent('T', null, 'a', NOW)).toMatchObject({ parentId: null, ancestorIds: [] });
    expect(setTaskParent('T', { id: 'P' }, 'a')).toMatchObject({ ancestorIds: ['P'] });
    expect(code(() => setTaskParent('T', { id: 'T' }, 'a'))).toBe('parentId:cycle');
    expect(code(() => setTaskParent('T', { id: 'P', ancestorIds: ['T'] }, 'a'))).toBe(
      'parentId:cycle',
    );
  });
});

describe('checklist', () => {
  const task = {
    checklist: [
      { id: 'a', text: 'A', done: false },
      { id: 'b', text: 'B', done: true },
    ],
  };
  const ids = (p: Record<string, unknown>) => (p.checklist as { id: string }[]).map((c) => c.id);
  it('adds, ticks, edits, removes and moves without mutating', () => {
    expect(ids(addChecklistItem(task, { id: 'c', text: ' C ' }, 'me'))).toEqual(['a', 'b', 'c']);
    expect(ids(addChecklistItem(task, { id: 'c', text: 'C' }, 'me', 0))).toEqual(['c', 'a', 'b']);
    expect(ids(addChecklistItem({}, { id: 'c', text: 'C' }, 'me'))).toEqual(['c']);
    expect(setChecklistItemDone(task, 'a', true, 'me', NOW)).toEqual({
      checklist: [
        { id: 'a', text: 'A', done: true },
        { id: 'b', text: 'B', done: true },
      ],
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
    expect(editChecklistItem(task, 'b', ' BB ', 'me').checklist).toEqual([
      { id: 'a', text: 'A', done: false },
      { id: 'b', text: 'BB', done: true },
    ]);
    expect(ids(removeChecklistItem(task, 'a', 'me'))).toEqual(['b']);
    expect(ids(moveChecklistItem(task, 'a', 5, 'me'))).toEqual(['b', 'a']);
    expect(ids(moveChecklistItem(task, 'b', -1, 'me'))).toEqual(['b', 'a']);
    expect(task.checklist[0]!.done).toBe(false);
  });
  it('validates', () => {
    expect(code(() => addChecklistItem(task, { id: 'a', text: 'X' }, 'me'))).toBe(
      'id:duplicate_id',
    );
    expect(code(() => addChecklistItem(task, { id: 'z', text: '' }, 'me'))).toBe('text:required');
    expect(code(() => setChecklistItemDone(task, 'zz', true, 'me'))).toBe('itemId:invalid');
    expect(code(() => editChecklistItem(task, 'a', '', 'me'))).toBe('text:required');
    const full = {
      checklist: Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, text: 'x', done: false })),
    };
    expect(code(() => addChecklistItem(full, { id: 'n', text: 'x' }, 'me'))).toBe(
      'checklist:too_many',
    );
  });
});

describe('pins', () => {
  it('builds project and task pins with deterministic ids', () => {
    expect(buildPin({ kind: 'project', projectId: 'P', taskId: 'ignored', order: 'a0' })).toEqual({
      kind: 'project',
      projectId: 'P',
      taskId: null,
      order: 'a0',
    });
    expect(buildPin({ kind: 'task', projectId: 'P', taskId: 'T', order: 'a1' })).toEqual({
      kind: 'task',
      projectId: 'P',
      taskId: 'T',
      order: 'a1',
    });
    expect(code(() => buildPin({ kind: 'task', projectId: 'P', order: 'a' }))).toBe(
      'taskId:required',
    );
    expect(code(() => buildPin({ kind: 'project', projectId: '', order: 'a' }))).toBe(
      'projectId:required',
    );
    expect(code(() => buildPin({ kind: 'x' as 'task', projectId: 'P', order: 'a' }))).toBe(
      'kind:invalid',
    );
    expect(code(() => buildPin({ kind: 'project', projectId: 'P', order: '' }))).toBe(
      'order:required',
    );
    expect(pinId('project', 'P')).toBe('p_P');
    expect(pinId('task', 'P', 'T')).toBe('t_P_T');
    expect(paths.pin('me', 'p_P')).toBe('people/me/pins/p_P');
  });
});
