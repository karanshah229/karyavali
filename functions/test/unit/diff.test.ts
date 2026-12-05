import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import {
  auditEventIds,
  diffComment,
  diffTask,
  needsNumber,
  resolveActor,
  responsibleIdsUpdate,
  type DocData,
} from '../../src/audit/diff';

const t1 = Timestamp.fromMillis(1_000);
const t2 = Timestamp.fromMillis(2_000);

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
    assigneeIds: ['alice'],
    responsibleIds: ['alice'],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'alice',
    archived: false,
    createdAt: t1,
    updatedAt: t1,
    lastModifiedBy: 'alice',
    ...overrides,
  };
}

const types = (d: { type: string }[]) => d.map((x) => x.type);

describe('diffTask', () => {
  it('returns nothing when both sides are missing or nothing audited changed', () => {
    expect(diffTask(null, null)).toEqual([]);
    expect(
      diffTask(
        task(),
        task({
          order: 'a1',
          updatedAt: t2,
          lastModifiedBy: 'bob',
          number: 7,
          statusCategory: 'open',
          responsibleIds: ['x'],
        }),
      ),
    ).toEqual([]);
  });

  it('records creation with a small snapshot', () => {
    const [e] = diffTask(null, task());
    expect(e).toEqual({
      type: 'task_created',
      field: null,
      old: null,
      new: null,
      meta: {
        title: 'Buy milk',
        columnId: 'todo',
        columnName: null,
        statusCategory: 'open',
        assigneeIds: ['alice'],
        kind: 'task',
        parentId: null,
      },
    });
  });

  it('records a hard delete', () => {
    expect(diffTask(task(), null)).toEqual([
      { type: 'task_deleted', field: null, old: null, new: null, meta: { hard: true } },
    ]);
  });

  it('records soft delete and restore', () => {
    expect(types(diffTask(task(), task({ deletedAt: t2 })))).toEqual(['task_deleted']);
    expect(types(diffTask(task({ deletedAt: t2 }), task({ deletedAt: null })))).toEqual([
      'task_restored',
    ]);
  });

  it('records a status move with categories', () => {
    const [e] = diffTask(task(), task({ columnId: 'doing', statusCategory: 'in_progress' }));
    expect(e).toMatchObject({
      type: 'status_moved',
      field: 'columnId',
      old: 'todo',
      new: 'doing',
      meta: { oldCategory: 'open', newCategory: 'in_progress' },
    });
    expect(e!.meta).not.toHaveProperty('openBlockerIds');
  });

  it('records open blockers when moved to done while blocked', () => {
    const [e] = diffTask(
      task(),
      task({
        columnId: 'done',
        statusCategory: 'done',
        openBlockerCount: 1,
        openBlockerIds: ['t9'],
        blockedByIds: ['t9', 't8'],
      }),
    );
    expect(e!.meta).toMatchObject({ newCategory: 'done', openBlockerIds: ['t9'] });
    const [f] = diffTask(
      task(),
      task({
        columnId: 'done',
        statusCategory: 'done',
        openBlockerCount: 2,
        blockedByIds: ['t9', 't8'],
      }),
    );
    expect(f!.meta).toMatchObject({ openBlockerIds: ['t9', 't8'] });
    const [g] = diffTask(
      task(),
      task({ columnId: 'done', statusCategory: 'done', openBlockerCount: 0, blockedByIds: ['t9'] }),
    );
    expect(g!.meta).not.toHaveProperty('openBlockerIds');
  });

  it('records each assignee added and removed', () => {
    const d = diffTask(
      task({ assigneeIds: ['alice', 'bob'] }),
      task({ assigneeIds: ['bob', 'carol', 'dan'] }),
    );
    expect(d.map((x) => [x.type, x.old, x.new])).toEqual([
      ['assignee_added', null, 'carol'],
      ['assignee_added', null, 'dan'],
      ['assignee_removed', 'alice', null],
    ]);
  });

  it('records completions with the resulting task state', () => {
    const before = task({ assigneeIds: ['alice', 'bob'], completion: { mode: 'all', doneBy: {} } });
    const half = task({
      assigneeIds: ['alice', 'bob'],
      completion: { mode: 'all', doneBy: { alice: t2 } },
    });
    const full = task({
      assigneeIds: ['alice', 'bob'],
      completion: { mode: 'all', doneBy: { alice: t2, bob: t2 } },
    });
    expect(diffTask(before, half)).toEqual([
      {
        type: 'completed_by',
        field: 'completion.doneBy',
        old: null,
        new: 'alice',
        meta: { taskComplete: false, mode: 'all', done: 1, total: 2 },
      },
    ]);
    expect(diffTask(half, full)[0]).toMatchObject({
      type: 'completed_by',
      new: 'bob',
      meta: { taskComplete: true },
    });
    expect(diffTask(full, half)[0]).toMatchObject({
      type: 'completion_undone',
      old: 'bob',
      meta: { taskComplete: false },
    });
  });

  it('treats a missing completion as nobody done', () => {
    const d = diffTask(
      task({ completion: undefined }),
      task({ completion: { mode: 'any', doneBy: { alice: t1 } } }),
    );
    expect(d[0]).toMatchObject({ type: 'completed_by', meta: { taskComplete: true } });
    expect(d[1]).toMatchObject({
      type: 'field_changed',
      field: 'completion.mode',
      old: null,
      new: 'any',
    });
  });

  it('records field changes with old and new values', () => {
    const d = diffTask(
      task(),
      task({
        title: 'Buy oat milk',
        priority: 'high',
        dueAt: t2,
        dueHasTime: true,
        tagIds: ['x'],
        checklist: [{ id: 'c', text: 'a', done: false }],
        completion: { mode: 'all', doneBy: {} },
      }),
    );
    expect(d.map((x) => [x.type, x.field, x.old, x.new])).toEqual([
      ['tag_added', 'tagIds', null, 'x'],
      ['checklist_item_added', 'checklist', null, 'a'],
      ['field_changed', 'title', 'Buy milk', 'Buy oat milk'],
      ['field_changed', 'priority', null, 'high'],
      ['field_changed', 'dueAt', null, t2],
      ['field_changed', 'completion.mode', 'any', 'all'],
    ]);
    expect(d[4]!.meta).toEqual({ oldHasTime: false, newHasTime: true });
  });

  it('compares timestamps by value and ignores undefined vs null', () => {
    expect(
      diffTask(task({ dueAt: Timestamp.fromMillis(5) }), task({ dueAt: Timestamp.fromMillis(5) })),
    ).toEqual([]);
    expect(diffTask(task({ priority: undefined }), task({ priority: null }))).toEqual([]);
    expect(diffTask(task({ fields: { a: { b: 1 } } }), task({ fields: { a: { b: 1 } } }))).toEqual(
      [],
    );
    expect(
      diffTask(task({ fields: { a: { b: 1 } } }), task({ fields: { a: { b: 2 } } }))[0],
    ).toMatchObject({ field: 'custom:a' }); // M4 (E67): one entry per custom field
  });

  it('strips undefined from stored values', () => {
    const drafts = diffTask(task(), task({ fields: { a: undefined, b: [undefined, 1] } }));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.field).toBe('custom:b');
    expect(drafts[0]!.new).toEqual([null, 1]);
  });
});

describe('diffComment', () => {
  const c = (o: DocData = {}): DocData => ({
    authorId: 'bob',
    body: 'hi',
    createdAt: t1,
    lastModifiedBy: 'bob',
    ...o,
  });

  it('records add, edit, soft delete and hard delete', () => {
    expect(diffComment('c1', null, c({ parentCommentId: 'c0' }))).toEqual([
      {
        type: 'comment_added',
        field: 'body',
        old: null,
        new: 'hi',
        meta: { commentId: 'c1', parentCommentId: 'c0', parentAuthorId: null, mentionIds: [] },
      },
    ]);
    expect(diffComment('c1', c(), c({ body: 'hello' }))).toEqual([
      {
        type: 'comment_edited',
        field: 'body',
        old: 'hi',
        new: 'hello',
        meta: { commentId: 'c1', mentionIds: [], addedMentionIds: [] },
      },
    ]);
    expect(diffComment('c1', c(), c({ deletedAt: t2 }))).toEqual([
      // The deleted text is not in History (A27 revised): it goes to the author-only store.
      { type: 'comment_deleted', field: 'body', old: null, new: null, meta: { commentId: 'c1' } },
    ]);
    expect(diffComment('c1', c(), null)[0]).toMatchObject({
      type: 'comment_deleted',
      meta: { hard: true },
    });
  });

  it('ignores reactions and no-op writes', () => {
    expect(diffComment('c1', null, null)).toEqual([]);
    expect(diffComment('c1', c(), c({ reactions: { '👍': ['alice'] } }))).toEqual([]);
  });
});

describe('resolveActor', () => {
  it('uses lastModifiedBy of the after state', () => {
    expect(
      resolveActor(task({ lastModifiedBy: 'alice' }), task({ lastModifiedBy: 'bob' })),
    ).toEqual({ actorId: 'bob', actorKind: 'user' });
    expect(resolveActor(null, task({ lastModifiedBy: 'carol' }))).toEqual({
      actorId: 'carol',
      actorKind: 'user',
    });
  });

  it('attributes hard deletes to the system with the last editor', () => {
    expect(resolveActor(task({ lastModifiedBy: 'alice' }), null)).toEqual({
      actorId: 'alice',
      actorKind: 'system',
    });
  });

  it('falls back to another field, else system', () => {
    expect(resolveActor(null, { authorId: 'bob' }, 'authorId')).toEqual({
      actorId: 'bob',
      actorKind: 'user',
    });
    expect(resolveActor(null, { title: 'x' })).toEqual({ actorId: null, actorKind: 'system' });
    expect(resolveActor(null, null)).toEqual({ actorId: null, actorKind: 'system' });
  });
});

describe('auditEventIds', () => {
  it('is deterministic, ordered and path-safe', () => {
    expect(auditEventIds('abc/def:1', 3)).toEqual([
      'abc_def_1_000',
      'abc_def_1_001',
      'abc_def_1_002',
    ]);
    expect(auditEventIds('x', 0)).toEqual([]);
  });
});

describe('needsNumber', () => {
  it('only for live, unnumbered, non-mirror tasks', () => {
    expect(needsNumber(task())).toBe(true);
    expect(needsNumber(task({ number: 3 }))).toBe(false);
    expect(needsNumber(task({ kind: 'mirror' }))).toBe(false);
    expect(needsNumber(task({ deletedAt: t1 }))).toBe(false);
    expect(needsNumber(null)).toBe(false);
  });
});

describe('responsibleIdsUpdate', () => {
  it('returns the wanted ids only when they differ', () => {
    expect(responsibleIdsUpdate(task())).toBeNull();
    expect(responsibleIdsUpdate(task({ assigneeIds: [], responsibleIds: ['alice'] }))).toBeNull();
    expect(responsibleIdsUpdate(task({ assigneeIds: ['bob'], responsibleIds: ['alice'] }))).toEqual(
      ['bob'],
    );
    expect(responsibleIdsUpdate(task({ assigneeIds: [], responsibleIds: undefined }))).toEqual([
      'alice',
    ]);
    expect(
      responsibleIdsUpdate(
        task({ assigneeIds: [], creatorId: undefined, responsibleIds: undefined }),
      ),
    ).toEqual([]);
    expect(responsibleIdsUpdate(task({ kind: 'mirror', responsibleIds: undefined }))).toBeNull();
    expect(responsibleIdsUpdate(null)).toBeNull();
  });
});
