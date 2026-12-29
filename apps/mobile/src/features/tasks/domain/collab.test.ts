import { mentionToken } from '@karyavali/shared';

import { taskRights } from './access';
import { assigneeNames, blockedBody, notDoneLine, spokenList } from './collab-text';
import {
  applyTextChange,
  fromStoredBody,
  insertMention,
  mentionedIds,
  mentionQuery,
  toStoredBody,
  visibleReplies,
  visibleThreads,
} from './comment-view';
import { circleIntent, completionGate, needsConfirm, ringArcs } from './completion-flow';
import { defaultActivityTab, mentionCandidates, mentionWarning } from './mention-people';
import { existingRelation, relationGroups, relationUnavailable } from './relation-view';
import { makeTask, ts } from '../__fixtures__/tasks';
import { pushRecentTask } from '../stores/recent-tasks';

const everyone = (doneBy: Record<string, unknown> = {}, patch = {}) =>
  makeTask({
    assigneeIds: ['me', 'amit', 'raj'],
    completion: { mode: 'all', doneBy: doneBy as never },
    ...patch,
  });

describe('taskRights (ux-spec 12.1)', () => {
  const task = makeTask({ assigneeIds: ['amit'], responsibleIds: ['amit'] });
  it('owner and members edit everything', () => {
    const r = taskRights({ role: 'member', task, pid: 'me' });
    expect(r).toMatchObject({
      edit: true,
      full: true,
      remove: true,
      manageAssignees: true,
      editRelations: true,
      comment: true,
    });
    expect(r.taskOnlyView).toBe(false);
  });
  it('an unassigned Viewer only reads', () => {
    const r = taskRights({ role: 'viewer', task, pid: 'me' });
    expect(r).toMatchObject({
      edit: false,
      full: false,
      remove: false,
      changeStatus: false,
      comment: false,
      viewerReadOnly: true,
    });
  });
  it('an assigned Viewer edits the task (KD-77) but keeps the project view', () => {
    const r = taskRights({ role: 'viewer', task, pid: 'amit' });
    expect(r).toMatchObject({
      edit: true,
      remove: true,
      manageAssignees: true,
      full: false,
      editRelations: false,
      changeStatus: true,
      tickChecklist: true,
      comment: true,
      unassignSelf: true,
      taskOnlyView: false,
    });
  });
  it('a non-member assignee gets the task-only view', () => {
    const r = taskRights({ role: null, task, pid: 'amit' });
    expect(r).toMatchObject({
      taskOnlyView: true,
      onlyOwnCompletion: true,
      edit: true,
      full: false,
    });
  });
  it('KD-77: assigned to a task above it: edits it too, and is only a guest on it', () => {
    const under = { ...task, inheritedIds: ['me', 'amit'] };
    expect(taskRights({ role: null, task: under, pid: 'me' })).toMatchObject({
      access: 'task_only',
      edit: true,
      full: false,
      remove: true,
      changeStatus: true,
      tickChecklist: true,
      comment: true,
      unassignSelf: false,
      viewerReadOnly: false,
      taskOnlyView: true,
      inherited: true,
      inheritedOnly: true,
    });
    // Assigned to both: works on it, and can open the one above.
    expect(taskRights({ role: null, task: under, pid: 'amit' })).toMatchObject({
      access: 'task_only',
      changeStatus: true,
      inherited: true,
      inheritedOnly: false,
    });
    expect(taskRights({ role: 'member', task: under, pid: 'me' })).toMatchObject({
      edit: true,
      taskOnlyView: false,
      inherited: false,
      inheritedOnly: false,
    });
  });
  it('archived tasks are read-only', () => {
    const r = taskRights({ role: 'owner', task: { ...task, archived: true }, pid: 'me' });
    expect(r.edit).toBe(false);
    expect(r.changeStatus).toBe(false);
    // But they can be unarchived or deleted.
    expect(r.remove).toBe(true);
  });
});

describe('completion flow (12.4.2, 12.8)', () => {
  it('Anyone completes and 0–1 assignees: plain complete / reopen', () => {
    expect(circleIntent(makeTask({}), 'me')).toEqual({ kind: 'complete' });
    expect(
      circleIntent(
        makeTask({ assigneeIds: ['me'], completion: { mode: 'all', doneBy: {} } }),
        'me',
      ),
    ).toEqual({ kind: 'complete' });
    expect(circleIntent(makeTask({ statusCategory: 'done' }), 'me')).toEqual({ kind: 'reopen' });
  });
  it('Everyone completes: my part, the last part, non-assignees and reopening', () => {
    expect(circleIntent(everyone(), 'me')).toEqual({ kind: 'part-done', completes: false });
    expect(circleIntent(everyone({ amit: ts(1), raj: ts(1) }), 'me')).toEqual({
      kind: 'part-done',
      completes: true,
    });
    expect(circleIntent(everyone({ me: ts(1) }), 'me')).toEqual({ kind: 'part-undone' });
    expect(circleIntent(everyone(), 'boss')).toEqual({ kind: 'complete-for-everyone' });
    expect(circleIntent(everyone({}, { statusCategory: 'done' }), 'me')).toEqual({
      kind: 'reopen-part',
    });
  });
  it('asks "Complete for everyone?" with the people not done (not the actor)', () => {
    const gate = completionGate(everyone({ amit: ts(1) }), 'me', { kind: 'move-to-done' });
    expect(gate).toEqual({ notDoneIds: ['raj'], blocked: false });
    expect(needsConfirm(gate)).toBe(true);
  });
  it('asks "Complete while blocked?" only when the action completes the task', () => {
    const blocked = { openBlockerCount: 1, openBlockerIds: ['b1'] };
    expect(completionGate(makeTask(blocked), 'me', { kind: 'complete' }).blocked).toBe(true);
    expect(
      completionGate(everyone({}, blocked), 'me', { kind: 'part-done', completes: false }),
    ).toEqual({ notDoneIds: [], blocked: false });
    expect(
      completionGate(everyone({}, blocked), 'me', { kind: 'part-done', completes: true }).blocked,
    ).toBe(true);
    // One alert with both parts when both apply.
    expect(completionGate(everyone({}, blocked), 'me', { kind: 'move-to-done' })).toEqual({
      notDoneIds: ['amit', 'raj'],
      blocked: true,
    });
    expect(needsConfirm(completionGate(makeTask({}), 'me', { kind: 'complete' }))).toBe(false);
  });
  it('draws my arc last', () => {
    expect(ringArcs(everyone({ amit: ts(1) }), 'me')).toEqual([
      { personId: 'amit', done: true },
      { personId: 'raj', done: false },
      { personId: 'me', done: false },
    ]);
  });
});

describe('collab text', () => {
  const b = (title: string) => ({ title, shortId: 'HOME-9', statusName: 'Doing' });
  it('T13 bodies', () => {
    expect(blockedBody('Buy router', [b('Configure network')])).toBe(
      'Buy router is blocked by Configure network (HOME-9, Doing).',
    );
    expect(blockedBody('Buy router', [b('Configure network'), b('Order cable')])).toBe(
      'Buy router is blocked by 2 open tasks: Configure network and Order cable.',
    );
    expect(blockedBody('Buy router', [b('A'), b('B'), b('C')])).toBe(
      'Buy router is blocked by 3 open tasks: A, B and 1 more.',
    );
    expect(blockedBody('Buy router', [null])).toBe(
      "Buy router is blocked by a task you can't see.",
    );
  });
  it('people lines', () => {
    expect(notDoneLine(['Rajesh'])).toBe("Rajesh hasn't marked their part done.");
    expect(notDoneLine(['A', 'B'])).toBe("2 people haven't marked their part done.");
    expect(notDoneLine([])).toBeNull();
    expect(assigneeNames(['Amit', 'Rajesh', 'Priya', 'Sam'])).toBe('Amit, Rajesh +2');
    expect(spokenList(['Amit', 'Rajesh', 'Priya'])).toBe('Amit, Rajesh and Priya');
  });
});

describe('comments view and composer tokens (12.4.7, 12.4.8)', () => {
  it('pages threads and collapses long reply lists', () => {
    const threads = Array.from({ length: 25 }, (_, i) => ({ comment: i, replies: [] }));
    expect(visibleThreads(threads, false)).toMatchObject({ hidden: 5 });
    expect(visibleThreads(threads, false).shown[0]?.comment).toBe(5);
    expect(visibleReplies([1, 2, 3, 4, 5], false)).toEqual({ shown: [4, 5], hidden: 3 });
    expect(visibleReplies([1, 2, 3], false)).toEqual({ shown: [1, 2, 3], hidden: 0 });
  });
  it('detects "@query" at the start of a word', () => {
    expect(mentionQuery('Hi @am', 6)).toEqual({ start: 3, query: 'am' });
    expect(mentionQuery('mail@am', 7)).toBeNull();
    expect(mentionQuery('Hi @am x', 8)).toBeNull();
  });
  it('inserts tokens, deletes them whole, and stores person ids', () => {
    let state = { text: 'Hi @am', mentions: [] as { personId: string; name: string }[] };
    const next = insertMention(state, 3, 6, { personId: 'amit', name: 'Amit' });
    expect(next.text).toBe('Hi @Amit ');
    state = { text: next.text + 'check', mentions: next.mentions };
    expect(toStoredBody(state)).toBe(`Hi ${mentionToken('amit')} check`);
    expect(mentionedIds(state)).toEqual(['amit']);
    // Backspace inside the token removes all of it.
    const back = applyTextChange({ text: 'Hi @Amit', mentions: next.mentions }, 'Hi @Ami');
    expect(back).toEqual({ text: 'Hi ', mentions: [] });
    // Typing elsewhere keeps the mention.
    const typed = applyTextChange(state, `${state.text}!`);
    expect(typed.mentions).toHaveLength(1);
    expect(fromStoredBody(`Hi @{amit}!`, () => 'Amit')).toEqual({
      text: 'Hi @Amit!',
      mentions: [{ personId: 'amit', name: 'Amit' }],
    });
  });
  it('KD-29: a pasted multi-line markdown comment keeps its line breaks and mentions', () => {
    const state = { text: 'Hi @Amit ', mentions: [{ personId: 'amit', name: 'Amit' }] };
    const pasted = '\n## Plan\n- one\n- two\n\nThanks';
    const next = applyTextChange(state, state.text + pasted);
    expect(next.text).toBe(`Hi @Amit ${pasted}`);
    expect(toStoredBody(next)).toBe(`Hi ${mentionToken('amit')} \n## Plan\n- one\n- two\n\nThanks`);
    expect(fromStoredBody(toStoredBody(next), () => 'Amit')).toEqual(next);
  });
});

describe('mentions list and warning (12.4.7, E37)', () => {
  const person = (id: string) => ({
    name: { amit: 'Amit', raj: 'Rajesh', pri: 'Priya' }[id] ?? id,
    avatarUrl: null,
    dormant: false,
  });
  const input = {
    viewerId: 'me',
    taskOnly: false,
    assigneeIds: ['amit'],
    creatorId: 'me',
    commenterIds: ['pri'],
    memberIds: ['me', 'raj'],
    contacts: [{ personId: 'sam', name: 'Sam', avatarUrl: null, onApp: true }],
    person,
  };
  it('orders assignees, members, then contacts; filters by name', () => {
    expect(mentionCandidates(input, '').map((c) => [c.personId, c.subtitle])).toEqual([
      ['amit', 'assignee'],
      ['raj', 'member'],
      ['sam', 'onApp'],
    ]);
    expect(mentionCandidates(input, 'ra').map((c) => c.personId)).toEqual(['raj']);
  });
  it('task-only people only see people on the task', () => {
    expect(
      mentionCandidates({ ...input, taskOnly: true, memberIds: [] }, '').map((c) => c.subtitle),
    ).toEqual(['onTask', 'onTask', 'onApp']);
  });
  it('warns about people who cannot see the task', () => {
    const base = {
      viewerId: 'me',
      taskOnly: false,
      isOwner: false,
      personal: false,
      memberIds: ['me', 'raj'],
      assigneeIds: ['amit'],
      responsibleIds: ['amit'],
    };
    expect(mentionWarning({ ...base, mentionedIds: ['raj', 'amit'] })).toBeNull();
    // KD-77: assigned to a task above it.
    expect(mentionWarning({ ...base, inheritedIds: ['sam'], mentionedIds: ['sam'] })).toBeNull();
    expect(mentionWarning({ ...base, mentionedIds: ['sam'] })).toEqual({
      kind: 'cantSee',
      personIds: ['sam'],
    });
    expect(mentionWarning({ ...base, isOwner: true, mentionedIds: ['sam'] })?.kind).toBe('owner');
    expect(mentionWarning({ ...base, taskOnly: true, mentionedIds: ['raj'] })?.kind).toBe('maySee');
  });
  it('picks the default activity tab', () => {
    const a = { commentCount: 0, viewerId: 'me', assigneeIds: [] as string[], memberCount: 1 };
    expect(defaultActivityTab(a)).toBe('history');
    expect(defaultActivityTab({ ...a, commentCount: 2 })).toBe('comments');
    expect(defaultActivityTab({ ...a, assigneeIds: ['amit'] })).toBe('comments');
    expect(defaultActivityTab({ ...a, memberCount: 3 })).toBe('comments');
  });
});

describe('relations (12.4.4, 12.7)', () => {
  const task = makeTask({ id: 't1', blockedByIds: ['x2'] });
  const rel = (id: string, type: string, deletedAt: unknown = null) =>
    ({ id, type, deletedAt }) as never;
  it('marks unavailable candidates', () => {
    expect(relationUnavailable(task, task, 'blocked_by', [])).toEqual({ reason: 'self' });
    expect(
      relationUnavailable(task, makeTask({ id: 'x1' }), 'blocks', [rel('home__x1', 'blocks')]),
    ).toEqual({ reason: 'related' });
    expect(
      relationUnavailable(task, makeTask({ id: 'x1' }), 'blocks', [
        rel('home__x1', 'blocks', ts(1)),
      ]),
    ).toBeNull();
    expect(
      relationUnavailable(task, makeTask({ id: 'x3', blockedByIds: ['t1'] }), 'blocked_by', []),
    ).toEqual({ reason: 'loop' });
    expect(relationUnavailable(task, makeTask({ id: 'x2' }), 'blocks', [])).toEqual({
      reason: 'loop',
    });
  });
  it('groups live relations with done tasks last and finds removed ones to re-use', () => {
    const list = [
      rel('a', 'blocked_by'),
      rel('b', 'blocked_by'),
      rel('c', 'relates_to'),
      rel('d', 'blocks', ts(1)),
    ];
    const groups = relationGroups(list, (r) => (r as { id: string }).id === 'a');
    expect(groups.map((g) => [g.type, g.items.map((i) => (i as { id: string }).id)])).toEqual([
      ['blocked_by', ['b', 'a']],
      ['relates_to', ['c']],
    ]);
    expect(
      existingRelation([rel('home__x1', 'blocks', ts(1))], makeTask({ id: 'x1' })),
    ).toBeTruthy();
  });
});

describe('recent tasks (T12 RECENT)', () => {
  it('keeps the newest first without duplicates', () => {
    const a = { projectId: 'p', taskId: 'a' };
    const b = { projectId: 'p', taskId: 'b' };
    expect(pushRecentTask([a, b], b)).toEqual([b, a]);
  });
});
