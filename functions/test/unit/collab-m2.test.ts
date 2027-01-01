import { describe, expect, it } from 'vitest';
import { AUDIT_TEXT_LIMIT, defaultColumns } from '@karyavali/shared';
import {
  diffComment,
  diffMember,
  diffRelation,
  diffTask,
  truncateDraft,
} from '../../src/audit/diff';
import { mergeDescription } from '../../src/audit/service';
import {
  blockerStateChanged,
  cardFields,
  cardSourceChanged,
  parentsToRecount,
  planCommentNotifications,
  planCompletionResolution,
  sameCard,
  newlyAssigned,
  taskAccessPeople,
} from '../../src/collab/plan';

const columns = defaultColumns();
const task = (o: Record<string, unknown> = {}) => ({
  kind: 'task',
  title: 'T',
  columnId: 'todo',
  statusCategory: 'open',
  assigneeIds: ['a', 'b'],
  responsibleIds: ['a', 'b'],
  completion: { mode: 'all', doneBy: {} },
  creatorId: 'c',
  archived: false,
  deletedAt: null,
  parentId: null,
  lastModifiedBy: 'a',
  ...o,
});

describe('audit truncation', () => {
  it('cuts long text to the limit and hashes the full text', () => {
    const long = 'x'.repeat(AUDIT_TEXT_LIMIT + 10);
    const d = truncateDraft({
      type: 'field_changed',
      field: 'description',
      old: 'short',
      new: long,
      meta: null,
    });
    expect((d.new as string).length).toBe(AUDIT_TEXT_LIMIT);
    expect(d.old).toBe('short');
    expect(d.meta).toMatchObject({ truncated: ['new'] });
    expect((d.meta as { newHash: string }).newHash).toMatch(/^[0-9a-f]{64}$/);
    const short = { type: 'field_changed', field: 'title', old: 'a', new: 'b', meta: null };
    expect(truncateDraft(short)).toBe(short);
  });

  it('diffTask truncates descriptions', () => {
    const [e] = diffTask(task({ description: '' }), task({ description: 'y'.repeat(2000) }));
    expect((e?.new as string).length).toBe(AUDIT_TEXT_LIMIT);
    expect(e?.meta).toMatchObject({ truncated: ['new'] });
  });

  it('mergeDescription keeps the first old side and takes the newest new side', () => {
    const merged = mergeDescription(
      { old: 'first', meta: { sourceMs: 1, truncated: ['old'], oldHash: 'h1' } },
      { type: 'field_changed', field: 'description', old: 'mid', new: 'last', meta: null },
      5,
    );
    expect(merged).toEqual({
      new: 'last',
      meta: { sourceMs: 5, coalesced: 2, truncated: ['old'], oldHash: 'h1' },
    });
  });
});

describe('M2 task History', () => {
  it('assignee removed: self (Unassign me) and member_removed reason', () => {
    const [self] = diffTask(task(), task({ assigneeIds: ['b'] }), { actorId: 'a' });
    expect(self).toMatchObject({ type: 'assignee_removed', old: 'a', meta: { self: true } });
    const [other] = diffTask(task(), task({ assigneeIds: ['b'] }), { actorId: 'c' });
    expect(other?.meta).toBeNull();
    const [byServer] = diffTask(
      task(),
      task({ assigneeIds: ['b'], serverNote: { code: 'member_removed', at: 1 } }),
      { actorId: 'c' },
    );
    expect(byServer?.meta).toEqual({ reason: 'member_removed' });
  });

  it('status_moved: completed_by_all reason and forced completion', () => {
    const [auto] = diffTask(
      task({ completion: { mode: 'all', doneBy: { a: 1 } } }),
      task({
        columnId: 'done',
        statusCategory: 'done',
        completion: { mode: 'all', doneBy: { a: 1, b: 2 } },
        serverNote: { code: 'completed_by_all', at: 1 },
      }),
      { columns },
    );
    expect(auto).toMatchObject({ type: 'status_moved', meta: { reason: 'completed_by_all' } });
    const [forced] = diffTask(
      task({ completion: { mode: 'all', doneBy: {} } }),
      task({
        columnId: 'done',
        statusCategory: 'done',
        completion: { mode: 'all', doneBy: { a: 1 } },
      }),
      { columns },
    );
    expect(forced?.meta).toMatchObject({ forced: true, doneCount: 1, total: 2 });
  });

  it('comments: reply author, mentions, deletions without text', () => {
    const c = (o = {}) => ({ authorId: 'a', body: 'hi @{b}', lastModifiedBy: 'a', ...o });
    expect(diffComment('x', null, c({ parentCommentId: 'p' }), 'z')[0]?.meta).toEqual({
      commentId: 'x',
      parentCommentId: 'p',
      parentAuthorId: 'z',
      mentionIds: ['b'],
    });
    expect(diffComment('x', c(), c({ body: 'hi @{b} @{d}' }))[0]?.meta).toMatchObject({
      addedMentionIds: ['d'],
    });
    const [del] = diffComment('x', c(), c({ body: '', deletedAt: 1 }));
    expect(del).toMatchObject({ type: 'comment_deleted', old: null, new: null });
    expect(diffComment('x', c({ deletedAt: 1, body: '' }), c({ deletedAt: 1, body: '' }))).toEqual(
      [],
    );
  });

  it('relations: added, removed, retyped; inverse phrasing for the other task', () => {
    const r = (o = {}) => ({
      type: 'blocked_by',
      otherProjectId: 'P',
      otherTaskId: 'B',
      deletedAt: null,
      ...o,
    });
    const other = { projectId: 'P', taskId: 'B', title: 'Buy', shortId: 'HOME-2' };
    expect(diffRelation(null, r(), other)).toEqual([
      {
        type: 'link_added',
        field: 'links',
        old: null,
        new: 'B',
        meta: {
          relationType: 'blocked_by',
          otherProjectId: 'P',
          otherTaskId: 'B',
          otherTitle: 'Buy',
          otherShortId: 'HOME-2',
        },
      },
    ]);
    expect(diffRelation(null, r(), { ...other, taskId: 'A' }, true)[0]?.meta).toMatchObject({
      relationType: 'blocks',
    });
    expect(diffRelation(r(), r({ deletedAt: 1 }), other).map((d) => d.type)).toEqual([
      'link_removed',
    ]);
    expect(diffRelation(r(), r({ type: 'relates_to' }), other).map((d) => d.type)).toEqual([
      'link_removed',
      'link_added',
    ]);
    expect(diffRelation(r(), r({ updatedAt: 5 }), other)).toEqual([]);
  });

  it('member History: added, role changed, joined; owner changes left to the callable', () => {
    const m = (o = {}) => ({ role: 'member', state: 'active', addedBy: 'o', via: 'invite', ...o });
    const added = diffMember('p', null, m({ state: 'pending' }));
    expect(added.drafts[0]).toMatchObject({
      type: 'member_added',
      new: 'p',
      meta: { state: 'pending' },
    });
    expect(added.actor).toEqual({ actorId: 'o', actorKind: 'user' });
    expect(diffMember('o', null, m({ role: 'owner', via: 'creator' })).drafts).toEqual([]);
    const role = diffMember('p', m(), m({ role: 'viewer', lastModifiedBy: 'o' }));
    expect(role.drafts[0]).toMatchObject({
      type: 'member_role_changed',
      old: 'member',
      new: 'viewer',
    });
    expect(role.actor.actorId).toBe('o');
    expect(diffMember('p', m({ role: 'owner' }), m({ role: 'member' })).drafts).toEqual([]);
    const joined = diffMember('p', m({ state: 'pending' }), m());
    expect(joined.drafts[0]?.type).toBe('member_joined');
    expect(joined.actor).toEqual({ actorId: 'p', actorKind: 'system' });
    expect(diffMember('p', m(), null).drafts).toEqual([]);
  });
});

describe('M2 trigger plans', () => {
  it('completion resolution: everyone done or the last not-done unassigned; never on status moves', () => {
    expect(
      planCompletionResolution(
        task(),
        task({ completion: { mode: 'all', doneBy: { a: 1, b: 1 } } }),
        columns,
      ),
    ).toEqual({ columnId: 'done', statusCategory: 'done' });
    expect(
      planCompletionResolution(
        task({ completion: { mode: 'all', doneBy: { a: 1 } } }),
        task({ assigneeIds: ['a'], completion: { mode: 'all', doneBy: { a: 1 } } }),
        columns,
      ),
    ).toEqual({ columnId: 'done', statusCategory: 'done' });
    expect(
      planCompletionResolution(
        task(),
        task({ completion: { mode: 'all', doneBy: { a: 1 } } }),
        columns,
      ),
    ).toBeNull();
    // A task-only person reopening in "Anyone completes" keeps the others' entries: no bounce back.
    expect(
      planCompletionResolution(
        task({
          columnId: 'done',
          statusCategory: 'done',
          completion: { mode: 'any', doneBy: { a: 1, b: 1 } },
        }),
        task({
          columnId: 'todo',
          statusCategory: 'open',
          completion: { mode: 'any', doneBy: { b: 1 } },
        }),
        columns,
      ),
    ).toBeNull();
    expect(planCompletionResolution(task(), task({ title: 'x' }), columns)).toBeNull();
  });

  it('blocker state, parents to recount and task access people', () => {
    expect(blockerStateChanged(task(), task({ statusCategory: 'done' }))).toBe(true);
    expect(blockerStateChanged(task(), task({ deletedAt: 1 }))).toBe(true);
    expect(blockerStateChanged(task(), task({ title: 'x' }))).toBe(false);
    expect(parentsToRecount(null, task({ parentId: 'p' }))).toEqual(['p']);
    expect(parentsToRecount(task({ parentId: 'p' }), task({ parentId: 'q' })).sort()).toEqual([
      'p',
      'q',
    ]);
    expect(parentsToRecount(task({ parentId: 'p' }), task({ parentId: 'p', title: 'x' }))).toEqual(
      [],
    );
    expect(
      parentsToRecount(task({ parentId: 'p' }), task({ parentId: 'p', statusCategory: 'done' })),
    ).toEqual(['p']);
    expect(
      taskAccessPeople(
        task(),
        task({ assigneeIds: ['b', 'e'], responsibleIds: ['b', 'e'] }),
      ).sort(),
    ).toEqual(['a', 'e']);
    expect(taskAccessPeople(task(), task({ deletedAt: 1 })).sort()).toEqual(['a', 'b']);
  });

  it('project cards: fields, access ids, change detection', () => {
    const p = { name: 'Home', key: 'HOME', columns, tags: {}, memberIds: ['o', 'm'], ownerId: 'o' };
    const card = cardFields(p, ['x', 'm'], ['y', 'x', 'm']);
    expect(card).toMatchObject({
      taskAccessIds: ['x'],
      // KD-103: in the project with own tasks only, `y` without a task; a member is not one of them.
      taskPeopleIds: ['x', 'y'],
      memberIds: ['o', 'm'],
      accessIds: ['m', 'o', 'x', 'y'],
      personal: false,
    });
    expect(sameCard({ ...card, updatedAt: 1 }, card)).toBe(true);
    expect(cardSourceChanged(p, { ...p, name: 'New' })).toBe(true);
    expect(cardSourceChanged(p, { ...p, nextNumber: 3 })).toBe(false);
  });

  it('KD-103: who a write assigns', () => {
    const t = (assigneeIds: string[], o = {}) => ({ assigneeIds, deletedAt: null, ...o });
    expect(newlyAssigned(null, t(['a', 'b', 'a']))).toEqual(['a', 'b']);
    expect(newlyAssigned(t(['a']), t(['a', 'b']))).toEqual(['b']);
    expect(newlyAssigned(t(['a']), t([]))).toEqual([]);
    expect(newlyAssigned(t(['a']), null)).toEqual([]);
    // Restored: nobody assigned them again.
    expect(newlyAssigned(t(['a'], { deletedAt: 1 }), t(['a']))).toEqual([]);
    expect(newlyAssigned(null, t(['a'], { deletedAt: 1 }))).toEqual([]);
    // A Linked task, and what stays behind of a task that moved.
    expect(newlyAssigned(null, t(['a'], { kind: 'mirror' }))).toEqual([]);
    expect(newlyAssigned(null, t(['a'], { movedTo: { projectId: 'q' } }))).toEqual([]);
  });

  it('comment notification plan: never the author; strongest reason once', () => {
    expect(
      planCommentNotifications({
        authorId: 'a',
        assigneeIds: ['a', 'b', 'c'],
        creatorId: 'd',
        mentionIds: ['b', 'a'],
        parentAuthorId: 'c',
        previousCommenterIds: ['e', 'b'],
      }),
    ).toEqual({ mentioned: ['b'], repliedTo: 'c', others: ['d', 'e'] });
  });
});
