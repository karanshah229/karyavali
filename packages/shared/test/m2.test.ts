import { describe, expect, it } from 'vitest';
import {
  addAssignee,
  buildMember,
  buildNewComment,
  buildRelation,
  changeMemberRole,
  changeRelationType,
  commentPlainText,
  commentSegments,
  completionResolution,
  completionSummary,
  ContractError,
  defaultColumns,
  deleteComment,
  editComment,
  groupRelations,
  groupThreads,
  inverseRelation,
  isBlocked,
  isOpenBlocker,
  M2_HISTORY_SENTENCES,
  mentionToken,
  parseMentions,
  paths,
  personCompletion,
  projectPermissions,
  reactionSummary,
  relationDocId,
  removeAssignee,
  removeRelation,
  replyTargetId,
  setAssignees,
  setCompletionMode,
  sortMembers,
  SUB_QUERIES,
  TASK_QUERIES,
  taskAccess,
  taskPermissions,
  toggleReaction,
  uncompleteTask,
} from '../src';

const NOW = 1000;

describe('members', () => {
  it('buildMember sets pending for people not on Karyavali yet', () => {
    const m = buildMember(
      { personId: 'b', personState: 'dormant', role: 'viewer', addedBy: 'a', via: 'invite' },
      NOW,
    );
    expect(m).toEqual({
      role: 'viewer',
      state: 'pending',
      addedBy: 'a',
      addedAt: NOW,
      via: 'invite',
    });
    expect(
      buildMember(
        { personId: 'b', personState: 'active', role: 'member', addedBy: 'a', via: 'assignment' },
        NOW,
      ).state,
    ).toBe('active');
  });

  it('buildMember rejects owner role, self-add and viewer by assignment', () => {
    expect(() =>
      buildMember({
        personId: 'a',
        personState: 'active',
        role: 'member',
        addedBy: 'a',
        via: 'invite',
      }),
    ).toThrow(ContractError);
    expect(() =>
      buildMember({
        personId: 'b',
        personState: 'active',
        role: 'owner' as 'member',
        addedBy: 'a',
        via: 'invite',
      }),
    ).toThrow(ContractError);
    expect(() =>
      buildMember({
        personId: 'b',
        personState: 'active',
        role: 'viewer',
        addedBy: 'a',
        via: 'assignment',
      }),
    ).toThrow(ContractError);
  });

  it('changeMemberRole stamps the actor', () => {
    expect(changeMemberRole('a', 'viewer', NOW)).toEqual({
      role: 'viewer',
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(() => changeMemberRole('a', 'owner' as 'viewer')).toThrow(ContractError);
  });

  it('permissions per role and task access', () => {
    expect(projectPermissions('owner').manageMembers).toBe(true);
    expect(projectPermissions('owner').leave).toBe(false);
    expect(projectPermissions('member')).toMatchObject({
      editTasks: true,
      comment: true,
      manageMembers: false,
    });
    expect(projectPermissions('viewer')).toMatchObject({
      viewProject: true,
      editTasks: false,
      comment: false,
    });
    expect(projectPermissions(null).viewProject).toBe(false);
    const t = { assigneeIds: ['c'], responsibleIds: ['c'] };
    expect(taskAccess('member', t, 'b')).toBe('full');
    expect(taskAccess(null, t, 'c')).toBe('task_only');
    expect(taskAccess('viewer', t, 'c')).toBe('task_only');
    expect(taskAccess('viewer', t, 'v')).toBe('read');
    expect(taskAccess(null, t, 'x')).toBe('none');
    // KD-77: assigned to a task above it; the higher right wins.
    const under = { ...t, inheritedIds: ['up', 'c'] };
    expect(taskAccess(null, under, 'up')).toBe('task_only');
    expect(taskAccess('viewer', under, 'up')).toBe('task_only');
    expect(taskAccess(null, under, 'c')).toBe('task_only');
    expect(taskAccess('member', under, 'up')).toBe('full');
    expect(taskAccess(null, under, 'x')).toBe('none');
    expect(taskPermissions('task_only')).toEqual({
      edit: true,
      full: false,
      changeStatus: true,
      completeOwn: true,
      tickChecklist: true,
      comment: true,
      onlyOwnCompletion: true,
    });
    expect(taskPermissions('full')).toMatchObject({ edit: true, full: true });
    expect(taskPermissions('read')).toMatchObject({ edit: false, full: false, comment: false });
  });

  it('sortMembers: owner, members, viewers, pending last', () => {
    const sorted = sortMembers([
      { personId: 'v', role: 'viewer', state: 'active' },
      { personId: 'p', role: 'member', state: 'pending' },
      { personId: 'm', role: 'member', state: 'active' },
      { personId: 'o', role: 'owner', state: 'active' },
    ]);
    expect(sorted.map((m) => m.personId)).toEqual(['o', 'm', 'p', 'v']);
  });
});

describe('assignment and completion', () => {
  const columns = defaultColumns();
  it('setAssignees dedupes and keeps responsibleIds', () => {
    expect(setAssignees({ creatorId: 'a' }, ['b', 'b', 'c'], 'a', NOW)).toEqual({
      assigneeIds: ['b', 'c'],
      responsibleIds: ['b', 'c'],
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(setAssignees({ creatorId: 'a' }, [], 'a', NOW).responsibleIds).toEqual(['a']);
    expect(addAssignee({ creatorId: 'a', assigneeIds: ['b'] }, 'c', 'a', NOW).assigneeIds).toEqual([
      'b',
      'c',
    ]);
    expect(
      removeAssignee({ creatorId: 'a', assigneeIds: ['b'] }, 'b', 'a', NOW).responsibleIds,
    ).toEqual(['a']);
    expect(setCompletionMode('a', 'all', NOW)['completion.mode']).toBe('all');
  });

  it('completionSummary and personCompletion', () => {
    const task = {
      assigneeIds: ['b', 'c'],
      completion: { mode: 'all' as const, doneBy: { b: 5 } },
    };
    const s = completionSummary(task);
    expect(s).toMatchObject({ complete: false, done: 1, total: 2, showProgress: true });
    expect(s.people).toEqual([
      { personId: 'b', done: true, at: 5 },
      { personId: 'c', done: false, at: null },
    ]);
    expect(personCompletion(task, 'b')).toBe('done');
    expect(personCompletion(task, 'c')).toBe('not_done');
    expect(personCompletion(task, 'x')).toBe('not_assigned');
  });

  it('completionResolution moves complete tasks to the first Done status only', () => {
    const base = { statusCategory: 'in_progress' as const, assigneeIds: ['b', 'c'] };
    expect(
      completionResolution({ ...base, completion: { mode: 'all', doneBy: { b: 1 } } }, columns),
    ).toBeNull();
    expect(
      completionResolution(
        { ...base, completion: { mode: 'all', doneBy: { b: 1, c: 1 } } },
        columns,
      ),
    ).toEqual({ columnId: 'done' });
    expect(
      completionResolution({ ...base, completion: { mode: 'any', doneBy: { b: 1 } } }, columns),
    ).toEqual({
      columnId: 'done',
    });
    expect(
      completionResolution(
        { ...base, statusCategory: 'done', completion: { mode: 'any', doneBy: {} } },
        columns,
      ),
    ).toBeNull();
  });

  it('uncompleteTask removes only my entry while not done, reopens when done', () => {
    const project = { columns };
    const partial = uncompleteTask(
      {
        project,
        task: {
          statusCategory: 'open',
          assigneeIds: ['b', 'c'],
          completion: { mode: 'all', doneBy: { b: 1, c: 2 } },
        },
        actorId: 'b',
        order: 'a0',
      },
      NOW,
    );
    expect(partial).toEqual({ 'completion.doneBy': { c: 2 }, lastModifiedBy: 'b', updatedAt: NOW });
    const reopened = uncompleteTask(
      {
        project,
        task: {
          statusCategory: 'done',
          assigneeIds: ['b', 'c'],
          completion: { mode: 'all', doneBy: { b: 1, c: 2 } },
        },
        actorId: 'b',
        order: 'a0',
        onlyOwnCompletion: true,
      },
      NOW,
    );
    expect(reopened).toMatchObject({ columnId: 'doing', 'completion.doneBy': { c: 2 } });
  });
});

describe('comments', () => {
  it('mentions are tokens; segments and plain text render names', () => {
    const body = `Hi ${mentionToken('p1')} and ${mentionToken('p2')}, ${mentionToken('p1')}!`;
    expect(parseMentions(body)).toEqual(['p1', 'p2']);
    expect(commentSegments('a @{x} b')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'mention', personId: 'x' },
      { kind: 'text', text: ' b' },
    ]);
    expect(commentPlainText('a @{x}', () => 'Amit')).toBe('a @Amit');
    expect(() => mentionToken('bad/id')).toThrow(ContractError);
  });

  it('buildNewComment trims, parses mentions and threads one level', () => {
    const c = buildNewComment({ authorId: 'a', body: '  hey @{b} ' }, NOW);
    expect(c).toEqual({
      authorId: 'a',
      body: 'hey @{b}',
      parentCommentId: null,
      mentionIds: ['b'],
      reactions: {},
      createdAt: NOW,
      editedAt: null,
      deletedAt: null,
      updatedAt: NOW,
      lastModifiedBy: 'a',
    });
    const reply = buildNewComment(
      { authorId: 'a', body: 'x', replyTo: { id: 'r1', parentCommentId: 'top' } },
      NOW,
    );
    expect(reply.parentCommentId).toBe('top');
    expect(replyTargetId({ id: 'top', parentCommentId: null })).toBe('top');
    expect(() => buildNewComment({ authorId: 'a', body: '   ' })).toThrow(ContractError);
    expect(() => buildNewComment({ authorId: 'a', body: 'x'.repeat(10_001) })).toThrow(
      ContractError,
    );
  });

  it('edit and delete are author-only and not on deleted comments', () => {
    const c = { authorId: 'a', deletedAt: null };
    expect(editComment(c, 'new @{z}', 'a', NOW)).toEqual({
      body: 'new @{z}',
      mentionIds: ['z'],
      editedAt: NOW,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(() => editComment(c, 'x', 'b')).toThrow(ContractError);
    expect(deleteComment(c, 'a', NOW)).toEqual({
      deletedAt: NOW,
      body: '',
      mentionIds: [],
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(() => deleteComment({ authorId: 'a', deletedAt: 5 }, 'a')).toThrow(ContractError);
  });

  it('reactions toggle my own entry; summary in fixed order', () => {
    const c = { reactions: { b: ['heart' as const] }, deletedAt: null };
    expect(toggleReaction(c, 'thumbs_up', 'a', NOW)).toEqual({
      'reactions.a': ['thumbs_up'],
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
    expect(toggleReaction(c, 'heart', 'b', NOW)['reactions.b']).toEqual([]);
    expect(() => toggleReaction(c, 'nope' as 'thumbs_up', 'a')).toThrow(ContractError);
    const s = reactionSummary({ reactions: { a: ['heart', 'thumbs_up'], b: ['heart'] } }, 'b');
    expect(s.map((r) => [r.key, r.count, r.mine])).toEqual([
      ['thumbs_up', 1, false],
      ['heart', 2, true],
    ]);
  });

  it('groupThreads orders threads, drops empty deleted tops', () => {
    const t = groupThreads([
      { id: 'r1', parentCommentId: 'c1', createdAtMs: 3 },
      { id: 'c2', parentCommentId: null, createdAtMs: 2, deletedAt: 9 },
      { id: 'c1', parentCommentId: null, createdAtMs: 1 },
      { id: 'c3', parentCommentId: null, createdAtMs: null },
    ]);
    expect(t.map((x) => [x.comment.id, x.replies.map((r) => r.id)])).toEqual([
      ['c1', ['r1']],
      ['c3', []],
    ]);
  });
});

describe('relations', () => {
  it('inverse types and deterministic ids', () => {
    expect(inverseRelation('blocked_by')).toBe('blocks');
    expect(inverseRelation('blocks')).toBe('blocked_by');
    expect(inverseRelation('relates_to')).toBe('relates_to');
    expect(inverseRelation('clones')).toBe('cloned_by');
    expect(relationDocId('P', 'T')).toBe('P__T');
    expect(paths.link('P', 'T', 'Q__U')).toBe('projects/P/tasks/T/links/Q__U');
  });

  it('buildRelation, change and remove', () => {
    const { id, relation } = buildRelation(
      {
        projectId: 'P',
        taskId: 'A',
        type: 'blocked_by',
        otherProjectId: 'P',
        otherTaskId: 'B',
        actorId: 'a',
      },
      NOW,
    );
    expect(id).toBe('P__B');
    expect(relation).toEqual({
      type: 'blocked_by',
      otherProjectId: 'P',
      otherTaskId: 'B',
      createdBy: 'a',
      createdAt: NOW,
      deletedAt: null,
      updatedAt: NOW,
      lastModifiedBy: 'a',
    });
    expect(() =>
      buildRelation({
        projectId: 'P',
        taskId: 'A',
        type: 'blocks',
        otherProjectId: 'P',
        otherTaskId: 'A',
        actorId: 'a',
      }),
    ).toThrow(ContractError);
    expect(changeRelationType('relates_to', 'a', NOW)).toMatchObject({
      type: 'relates_to',
      deletedAt: null,
    });
    expect(removeRelation('a', NOW)).toEqual({
      deletedAt: NOW,
      lastModifiedBy: 'a',
      updatedAt: NOW,
    });
  });

  it('blocked state and grouping', () => {
    expect(isBlocked({ statusCategory: 'open', openBlockerCount: 1 })).toBe(true);
    expect(isBlocked({ statusCategory: 'done', openBlockerCount: 1 })).toBe(false);
    expect(isOpenBlocker({ statusCategory: 'done' })).toBe(false);
    expect(isOpenBlocker({ statusCategory: 'open', deletedAt: 1 })).toBe(false);
    const g = groupRelations([
      { type: 'relates_to', deletedAt: null },
      { type: 'blocked_by', deletedAt: null },
      { type: 'blocks', deletedAt: 1 },
    ]);
    expect(g.map((x) => x.label)).toEqual(['Blocked by', 'Relates to']);
  });
});

describe('queries and history data', () => {
  it('assignedToMe and subcollection queries exist', () => {
    expect(TASK_QUERIES.assignedToMe.where[0]).toEqual(['assigneeIds', 'array-contains', '$param']);
    expect(SUB_QUERIES.comments.orderBy).toEqual([['createdAt', 'asc']]);
  });
  it('every M2 sentence names who or what changed', () => {
    for (const s of Object.values(M2_HISTORY_SENTENCES))
      expect(s).toMatch(/\{(actor|name)\}|^You /);
  });
});
