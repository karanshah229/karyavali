import { describe, expect, it } from 'vitest';
import { defaultColumns, type Column } from '@karyavali/shared';
import {
  fallbackColumn,
  planProjectChanges,
  planTaskFixes,
  projectInfo,
} from '../../src/tasks/integrity';
import type { DocData } from '../../src/audit/diff';

const NOW = 'NOW';
const DEL = 'DELETE';
const cols = defaultColumns();
const project = {
  columns: cols,
  deletedColumns: { review: { name: 'Review', category: 'in_progress', movedTo: 'done' } },
};

function task(o: DocData = {}): DocData {
  return {
    kind: 'task',
    title: 'x',
    columnId: 'todo',
    statusCategory: 'open',
    assigneeIds: [],
    responsibleIds: ['alice'],
    creatorId: 'alice',
    parentId: null,
    ancestorIds: [],
    archived: false,
    deletedAt: null,
    ...o,
  };
}

describe('projectInfo / fallbackColumn', () => {
  it('reads columns defensively', () => {
    expect(projectInfo(null)).toEqual({ columns: [], deletedColumns: {} });
    expect(
      projectInfo({ columns: [null, { id: 'a', category: 'open' }, { id: 1 }] }).columns,
    ).toEqual([{ id: 'a', category: 'open' }]);
  });
  it('prefers the target, then same type, then Not started, then first', () => {
    expect(fallbackColumn(cols, 'done', 'open')?.id).toBe('done');
    expect(fallbackColumn(cols, 'zz', 'in_progress')?.id).toBe('doing');
    expect(fallbackColumn(cols, null, 'weird')?.id).toBe('todo');
    const noOpen: Column[] = [{ id: 'd', name: 'D', category: 'done', order: 'a0' }];
    expect(fallbackColumn(noOpen, null, 'weird')?.id).toBe('d');
    expect(fallbackColumn([], null, 'open')).toBeNull();
  });
});

describe('planTaskFixes', () => {
  it('nothing to do for a consistent task', () => {
    expect(planTaskFixes('T', null, task(), project, null, NOW)).toEqual({
      update: null,
      cycle: false,
      ancestorIds: [],
    });
  });

  it('fixes an inconsistent statusCategory', () => {
    expect(
      planTaskFixes('T', null, task({ statusCategory: 'done' }), project, null, NOW).update,
    ).toEqual({
      statusCategory: 'open',
    });
  });

  it('moves a task out of a deleted status to its recorded target', () => {
    expect(
      planTaskFixes(
        'T',
        null,
        task({ columnId: 'review', statusCategory: 'in_progress' }),
        project,
        null,
        NOW,
      ).update,
    ).toEqual({ columnId: 'done', statusCategory: 'done' });
    expect(
      planTaskFixes(
        'T',
        null,
        task({ columnId: 'ghost', statusCategory: 'in_progress' }),
        project,
        null,
        NOW,
      ).update,
    ).toEqual({ columnId: 'doing' });
  });

  it('uses pending columnMoves when the Status was just deleted (race with onProjectWrite)', () => {
    const info = projectInfo({ columns: cols, columnMoves: { review: 'done' } });
    expect(info.columnMoves).toEqual({ review: 'done' });
    expect(
      planTaskFixes(
        'T',
        null,
        task({ columnId: 'review', statusCategory: 'in_progress' }),
        info,
        null,
        NOW,
      ).update,
    ).toEqual({ columnId: 'done', statusCategory: 'done' });
  });

  it('skips column checks without a project or for mirrors', () => {
    expect(
      planTaskFixes('T', null, task({ columnId: 'ghost' }), null, null, NOW).update,
    ).toBeNull();
    expect(
      planTaskFixes(
        'T',
        null,
        task({ kind: 'mirror', columnId: 'ghost', responsibleIds: undefined }),
        project,
        null,
        NOW,
      ).update,
    ).toBeNull();
  });

  it('KD-77: inheritedIds are the people of the task above, and those above it', () => {
    const parent = {
      exists: true,
      ancestorIds: [],
      assigneeIds: ['zoe', 'amy'],
      inheritedIds: ['bob', 'amy'],
    };
    const plan = (o: DocData, p: typeof parent | null = parent) =>
      planTaskFixes('T', null, task(o), project, p, NOW).update;
    const sub = { parentId: 'P', ancestorIds: ['P'] };
    const want = ['amy', 'bob', 'zoe'];
    expect(plan(sub)).toEqual({ inheritedIds: want });
    expect(plan({ ...sub, inheritedIds: ['mallory'] })).toEqual({ inheritedIds: want });
    expect(plan({ ...sub, inheritedIds: want })).toBeNull();
    // Nobody above, a parent that is gone, and no parent: an empty list, written only if needed.
    expect(plan(sub, { ...parent, assigneeIds: [], inheritedIds: [] })).toBeNull();
    expect(plan({ ...sub, inheritedIds: want }, { ...parent, exists: false })).toEqual({
      inheritedIds: [],
    });
    expect(plan({ inheritedIds: want }, null)).toEqual({ inheritedIds: [] });
    // Its own assignees are not above it; a Linked task has no people above.
    expect(plan({ assigneeIds: ['me'], responsibleIds: ['me'] }, null)).toBeNull();
  });

  it('computes ancestorIds from the parent chain', () => {
    const p = planTaskFixes(
      'T',
      null,
      task({ parentId: 'P' }),
      project,
      { exists: true, ancestorIds: ['G'] },
      NOW,
    );
    expect(p).toEqual({
      update: { ancestorIds: ['G', 'P'] },
      cycle: false,
      ancestorIds: ['G', 'P'],
    });
    expect(
      planTaskFixes(
        'T',
        null,
        task({ parentId: 'P' }),
        project,
        { exists: false, ancestorIds: ['G'] },
        NOW,
      ).ancestorIds,
    ).toEqual(['P']);
    expect(
      planTaskFixes('T', null, task({ ancestorIds: ['stale'] }), project, null, NOW).update,
    ).toEqual({
      ancestorIds: [],
    });
  });

  it('reverts a parent change that would form a cycle', () => {
    const before = task({ parentId: 'OLD', ancestorIds: ['OLD'] });
    const p = planTaskFixes(
      'T',
      before,
      task({ parentId: 'C', ancestorIds: ['T', 'C'] }),
      project,
      { exists: true, ancestorIds: ['T'] },
      NOW,
    );
    expect(p.cycle).toBe(true);
    expect(p.update).toEqual({
      parentId: 'OLD',
      ancestorIds: ['OLD'],
      serverNote: { code: 'parent_cycle', at: NOW },
    });
    const self = planTaskFixes('T', null, task({ parentId: 'T' }), project, null, NOW);
    expect(self.cycle).toBe(true);
    expect(self.update).toMatchObject({ parentId: null, serverNote: { code: 'parent_cycle' } });
  });

  it('maintains responsibleIds and missing defaults', () => {
    const p = planTaskFixes(
      'T',
      null,
      {
        kind: 'task',
        columnId: 'todo',
        statusCategory: 'open',
        assigneeIds: ['bob'],
        creatorId: 'alice',
      },
      project,
      null,
      NOW,
    );
    expect(p.update).toEqual({
      ancestorIds: [],
      responsibleIds: ['bob'],
      deletedAt: null,
      parentId: null,
      archived: false,
    });
  });
});

describe('planProjectChanges', () => {
  const proj = (o: DocData = {}): DocData => ({
    columns: cols,
    tags: { red: { name: 'Red', color: 'r' } },
    ...o,
  });

  it('no-op for create, delete or unrelated edits', () => {
    expect(planProjectChanges(null, proj(), DEL).projectUpdate).toBeNull();
    expect(planProjectChanges(proj(), null, DEL).projectUpdate).toBeNull();
    expect(planProjectChanges(proj(), proj({ name: 'x' }), DEL)).toEqual({
      removed: [],
      retyped: [],
      removedTags: [],
      projectUpdate: null,
    });
  });

  it('a deleted status uses columnMoves and is remembered; columnMoves is cleared', () => {
    const plan = planProjectChanges(
      proj(),
      proj({ columns: cols.filter((c) => c.id !== 'doing'), columnMoves: { doing: 'done' } }),
      DEL,
    );
    expect(plan.removed.map((r) => [r.id, r.movedTo.id])).toEqual([['doing', 'done']]);
    expect(plan.projectUpdate).toEqual({
      'deletedColumns.doing': { name: 'In progress', category: 'in_progress', movedTo: 'done' },
      columnMoves: DEL,
    });
  });

  it('without instructions the fallback is used', () => {
    const plan = planProjectChanges(
      proj(),
      proj({ columns: cols.filter((c) => c.id !== 'doing') }),
      DEL,
    );
    expect(plan.removed[0]!.movedTo.id).toBe('todo');
    const bad = planProjectChanges(
      proj(),
      proj({ columns: cols.filter((c) => c.id !== 'doing'), columnMoves: { doing: 'doing' } }),
      DEL,
    );
    expect(bad.removed[0]!.movedTo.id).toBe('todo');
    expect(planProjectChanges(proj(), proj({ columns: [] }), DEL).removed).toEqual([]);
  });

  it('a stale columnMoves is cleared', () => {
    expect(planProjectChanges(proj(), proj({ columnMoves: null }), DEL).projectUpdate).toEqual({
      columnMoves: DEL,
    });
  });

  it('retyped statuses and deleted tags', () => {
    const plan = planProjectChanges(
      proj(),
      proj({
        columns: cols.map((c) => (c.id === 'doing' ? { ...c, category: 'done' } : c)),
        tags: {},
      }),
      DEL,
    );
    expect(plan.retyped.map((c) => c.id)).toEqual(['doing']);
    expect(plan.removedTags).toEqual([{ id: 'red', name: 'Red', color: 'r' }]);
    expect(plan.projectUpdate).toEqual({ 'deletedTags.red': { name: 'Red', color: 'r' } });
    expect(
      planProjectChanges({ columns: cols, tags: 'bad' }, { columns: cols }, DEL).removedTags,
    ).toEqual([]);
  });
});
