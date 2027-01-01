/** KD-94 Approver: what the triggers decide, without Firestore. */
import { describe, expect, it } from 'vitest';
import { defaultColumns, PUSH_CATEGORIES, INBOX_PUSH_CATEGORY } from '@karyavali/shared';
import {
  approvalOf,
  APPROVER_REMOVED,
  handover,
  leavesTypeAlone,
  refusedFinish,
  reopenedComplete,
  waitingForOf,
} from '../../src/approval/plan';
import { diffTask } from '../../src/audit/diff';
import { cardFields, cardSourceChanged, planCompletionResolution } from '../../src/collab/plan';
import { groupedEvent } from '../../src/notify/bulk';
import { planTaskNotifications, pushText, type TaskNotifyContext } from '../../src/notify/plan';

const columns = defaultColumns();
const id = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const [todo, doing, done] = [id('open'), id('in_progress'), id('done')];

const stored = {
  name: 'Home',
  ownerId: 'owner',
  memberIds: ['owner', 'ravi', 'asha'],
  cannotApprove: [],
  approver: 'ravi',
  columns,
};
const approval = approvalOf(stored);
const none = approvalOf({ ...stored, approver: null });
type Doc = Record<string, unknown>;
const task = (over: Doc = {}): Doc => ({
  kind: 'task',
  title: 'Clean',
  columnId: todo,
  statusCategory: 'open',
  order: 'a1',
  assigneeIds: ['asha'],
  responsibleIds: ['asha'],
  creatorId: 'owner',
  completion: { mode: 'any', doneBy: {} },
  archived: false,
  deletedAt: null,
  lastModifiedBy: 'asha',
  ...over,
});
const parts = (...ids: string[]) => ({
  completion: { mode: 'any', doneBy: Object.fromEntries(ids.map((p) => [p, 1])) },
});
const inDone = { columnId: done, statusCategory: 'done' };

describe('the gate', () => {
  const resolve = (before: Doc, after: Doc, project = approval) =>
    planCompletionResolution(before, after, columns, project);
  it('a finished task waits when it has an approver', () => {
    expect(resolve(task(), task(parts('asha')))).toBeNull();
    expect(resolve(task(), task(parts('asha')), none)).toMatchObject({ columnId: done });
  });
  it("the approver's own part completes it", () => {
    const own = task({ ...parts('ravi'), lastModifiedBy: 'ravi' });
    expect(resolve(task(), own)).toMatchObject({ columnId: done });
    // Someone else's part, written by the approver's phone, does not.
    expect(resolve(task(), task({ ...parts('asha'), lastModifiedBy: 'ravi' }))).toBeNull();
  });
  it('taking the approver off a waiting task completes it', () => {
    const waiting = task(parts('asha'));
    expect(resolve(waiting, { ...waiting, approver: 'none' })).toMatchObject({ columnId: done });
    expect(resolve(waiting, { ...waiting, approver: 'owner' })).toBeNull();
  });
  it('a task that leaves Done would wait again at once', () => {
    const was = task({ ...parts('asha'), ...inDone });
    expect(reopenedComplete(was, task(parts('asha')), approval)).toBe(true);
    expect(reopenedComplete(was, task(parts('asha')), none)).toBe(false);
    expect(reopenedComplete(task(), task(parts('asha')), approval)).toBe(false);
  });
});

describe('the backstop: a Done Status under another type', () => {
  const lie = (over: Doc = {}) => task({ columnId: done, order: 'z', ...over });
  const refused = (before: Doc | null, after: Doc, project = approval) =>
    refusedFinish(before, after, { columns, deletedColumns: {} }, project);
  it('goes back to where it was', () => {
    const was = task({ columnId: doing, statusCategory: 'in_progress' });
    expect(refused(was, lie())).toEqual({
      columnId: doing,
      statusCategory: 'in_progress',
      order: 'a1',
    });
  });
  it('a new one starts in the first Status', () => {
    expect(refused(null, lie())).toEqual({ columnId: todo, statusCategory: 'open' });
  });
  it.each<[string, Doc | null, Doc, typeof approval]>([
    ['by the approver', task(), lie({ lastModifiedBy: 'ravi' }), approval],
    ['without an approver', task(), lie(), none],
    [
      'when the Owner deleted or retyped its Status',
      task(),
      lie({ serverWrite: { kind: 'bulk', id: 'x', reason: 'status_deleted' } }),
      approval,
    ],
    ['when it stays in that Status', lie(), lie({ title: 'New' }), approval],
    ['when it was done already', task(inDone), lie(), approval],
  ])('not %s', (_name, before, after, project) => {
    expect(refused(before, after, project)).toBeNull();
  });
  it('a new one from a template too, but not an import or a Linked task', () => {
    const back = { columnId: todo, statusCategory: 'open' };
    expect(refused(null, lie({ origin: 'template' }))).toEqual(back);
    expect(refused(null, lie({ origin: 'import' }))).toBeNull();
    expect(refused(null, lie({ kind: 'mirror' }))).toBeNull();
  });
  it('a deleted Status whose tasks become done', () => {
    const statuses = {
      columns,
      deletedColumns: { gone: { name: 'Old', category: 'open', movedTo: done } },
    };
    expect(refusedFinish(task(), task({ columnId: 'gone' }), statuses, approval)).toMatchObject({
      columnId: todo,
      statusCategory: 'open',
    });
  });
  it('another change to the task does not make it done meanwhile', () => {
    expect(leavesTypeAlone(lie(), lie({ title: 'New' }), lie(), approval)).toBe(true);
    // A late event of a change before the move.
    expect(leavesTypeAlone(task(), task({ title: 'New' }), lie(), approval)).toBe(true);
    expect(leavesTypeAlone(task(), lie(), lie(), approval)).toBe(false);
    expect(leavesTypeAlone(lie(), lie({ title: 'New' }), lie(), none)).toBe(false);
  });
  it('looks at the approver before the write', () => {
    expect(refused(task(), lie({ approver: 'none' }))).not.toBeNull();
  });
  it('leaves no trace in the Inbox or History', () => {
    const back = task({ serverNote: { code: 'approval_needed', at: 2 } });
    expect(planTaskNotifications(lie(), back, ctx())).toEqual([]);
    expect(diffTask(lie(), back, { columns, approval })).toEqual([]);
  });
});

describe('another approver for the whole project', () => {
  const waiting = task(parts('asha'));
  const to = (over: Doc) => approvalOf({ ...stored, ...over });
  it.each<[string, Doc, typeof approval, unknown]>([
    ['another person', waiting, to({ approver: 'asha' }), { to: 'asha' }],
    ['the named person left', waiting, to({ memberIds: ['owner', 'asha'] }), { to: 'owner' }],
    ['the named person became a Viewer', waiting, to({ cannotApprove: ['ravi'] }), { to: 'owner' }],
    ['nobody any more', waiting, to({ approver: null }), 'complete'],
    ['the same person', waiting, approval, null],
    ['a task with its own choice', { ...waiting, approver: 'asha' }, to({ approver: null }), null],
    ['a task that is not finished', task(), to({ approver: null }), null],
  ])('%s', (_name, t, now, expected) => {
    expect(handover(t, approval, now)).toEqual(expected);
  });
  it('people who see only a task get it on the project card', () => {
    expect(cardFields(stored, [], [])).toMatchObject({ approver: 'ravi', cannotApprove: [] });
    expect(cardSourceChanged(stored, { ...stored, cannotApprove: ['ravi'] })).toBe(true);
  });
});

function ctx(over: Partial<TaskNotifyContext> = {}): TaskNotifyContext {
  return {
    projectId: 'p',
    taskId: 't',
    actorId: 'asha',
    memberIds: stored.memberIds,
    commenterIds: [],
    approval,
    columnOf: (c) => {
      const col = columns.find((x) => x.id === c);
      return { name: col?.name ?? null, category: col?.category ?? null, deleted: false };
    },
    meta: { taskTitle: 'Clean', projectName: 'Home' },
    ...over,
  };
}
const told = (before: Doc | null, after: Doc, over: Partial<TaskNotifyContext> = {}) =>
  planTaskNotifications(before, after, ctx(over)).map((e) => [e.recipientId, e.type]);

describe('Inbox and push', () => {
  const waiting = task(parts('asha'));
  it('asks the approver once', () => {
    expect(told(task(), waiting)).toEqual([['ravi', 'approval_asked']]);
    expect(told(waiting, { ...waiting, title: 'Clean it' })).toEqual([]);
    expect(told(task(), waiting, { approval: none })).toEqual([]);
  });
  it('asks the Owner while the named person cannot', () => {
    const p = approvalOf({ ...stored, cannotApprove: ['ravi'] });
    expect(told(task(), waiting, { approval: p })).toEqual([['owner', 'approval_asked']]);
  });
  it('does not ask when it leaves Done', () => {
    const types = told({ ...waiting, ...inDone }, waiting, { actorId: 'ravi' }).map(([, t]) => t);
    expect(types).not.toContain('approval_asked');
  });
  it('tells another approver of one waiting task', () => {
    expect(told(waiting, { ...waiting, approver: 'owner' }, { actorId: 'ravi' })).toEqual([
      ['owner', 'approver_changed'],
    ]);
    expect(told(task(), task({ approver: 'owner' }), { actorId: 'ravi' })).toEqual([]);
  });
  it('approving says approved, to the usual people', () => {
    const events = planTaskNotifications(
      waiting,
      { ...waiting, ...inDone },
      ctx({ actorId: 'ravi' }),
    );
    expect(events.map((e) => [e.recipientId, e.type, e.meta.approved])).toEqual([
      ['asha', 'completed', true],
      ['owner', 'completed', true],
    ]);
  });
  it('sending back tells those who had finished, with the reason', () => {
    const back = task({ sentBack: { by: 'ravi', at: 5, reason: 'The oven' } });
    const events = planTaskNotifications(waiting, back, ctx({ actorId: 'ravi' }));
    expect(events).toMatchObject([{ recipientId: 'asha', type: 'sent_back', excerpt: 'The oven' }]);
  });
  it('is quiet about tasks done because nobody approves any more', () => {
    const stamp = { serverWrite: { kind: 'bulk', id: 'x', reason: APPROVER_REMOVED } };
    expect(told(waiting, { ...waiting, ...inDone, ...stamp }, { actorId: 'owner' })).toEqual([]);
  });
  it('one row for several', () => {
    const ask = planTaskNotifications(task(), waiting, ctx());
    expect(groupedEvent([...ask, ...ask])).toMatchObject({
      type: 'approval_asked_tasks',
      recipientId: 'ravi',
      meta: { taskCount: 2 },
    });
  });
  it('several that wait because of another change are one row about approving', () => {
    const changed = planTaskNotifications(waiting, { ...waiting, approver: 'owner' }, ctx());
    expect(changed).toMatchObject([{ recipientId: 'owner', type: 'approver_changed' }]);
    const row = groupedEvent([...changed, ...changed]);
    expect(row).toMatchObject({ type: 'approver_changed', meta: { taskCount: 2, taskList: true } });
    const ask = planTaskNotifications(task(), waiting, ctx());
    expect(groupedEvent([...ask, ...changed]).type).toBe('approval_asked_tasks');
  });
  it('asks for a task that was moved in, or waits because someone deleted their account', () => {
    expect(told(null, { ...waiting, movedFrom: { projectId: 'q' } })).toEqual([
      ['ravi', 'approval_asked'],
    ]);
    const both = task({
      assigneeIds: ['asha', 'bob'],
      completion: { mode: 'all', doneBy: { asha: 1 } },
    });
    const left = {
      ...both,
      assigneeIds: ['asha'],
      serverWrite: { kind: 'system', id: 'x', reason: 'account_deleted' },
    };
    expect(told(both, left)).toEqual([['ravi', 'approver_changed']]);
  });
  it.each(['en', 'hi', 'fr', 'de'] as const)('has a push text for each, in %s', (locale) => {
    const base = { actorName: 'Asha', projectName: 'Home', locale };
    const texts = [
      pushText({ ...base, type: 'approval_asked', taskTitle: 'Clean' }),
      pushText({ ...base, type: 'approval_asked_tasks', taskTitle: null, taskCount: 3 }),
      pushText({ ...base, type: 'approver_changed', taskTitle: null, taskCount: 2 }),
      pushText({ ...base, type: 'approver_changed', taskTitle: null, personName: 'Ravi' }),
      pushText({ ...base, type: 'approver_changed', taskTitle: null, projectCount: 2 }),
      pushText({ ...base, type: 'approver_changed', taskTitle: null, projectCount: 4 }),
      pushText({ ...base, type: 'approver_changed', taskTitle: 'Clean' }),
      pushText({ ...base, type: 'sent_back', taskTitle: 'Clean', excerpt: 'The oven' }),
      pushText({ ...base, type: 'completed', taskTitle: 'Clean', approved: true }),
      pushText({ ...base, type: 'completed_tasks', taskTitle: null, taskCount: 3, approved: true }),
    ];
    for (const t of texts) {
      expect(t?.title).toBeTruthy();
      expect(t?.body).toBeTruthy();
      expect(`${t?.title} ${t?.body}`).not.toMatch(/[{}]|undefined|null/);
    }
    expect(new Set(texts.map((t) => t?.title)).size).toBe(texts.length);
  });
  it('goes through the switches the plan names', () => {
    expect(PUSH_CATEGORIES).toContain(INBOX_PUSH_CATEGORY.sent_back);
    expect(INBOX_PUSH_CATEGORY.approval_asked).toBe('assignments');
    expect(INBOX_PUSH_CATEGORY.approver_changed).toBe('assignments');
  });
});

describe('History', () => {
  const waiting = task(parts('asha'));
  const drafts = (b: Doc, a: Doc) => diffTask(b, a, { columns, approval, actorId: 'x' });
  it('finished, waiting for approval', () => {
    expect(drafts(task(), waiting)).toMatchObject([
      { type: 'completed_by', new: 'asha', meta: { waitingFor: 'ravi' } },
    ]);
  });
  it('approved', () => {
    expect(drafts(waiting, { ...waiting, ...inDone })).toMatchObject([
      { type: 'status_moved', meta: { approved: true } },
    ]);
  });
  it('sent back, once and with the reason', () => {
    const back = task({ sentBack: { by: 'ravi', at: 5, reason: 'The oven' } });
    expect(drafts(waiting, back)).toMatchObject([{ type: 'sent_back', new: 'The oven' }]);
    // The server clearing it when the task is done is no entry.
    expect(drafts(back, { ...back, sentBack: null })).toEqual([]);
  });
  it('the approver set, changed or removed, but not when a copy brings it along', () => {
    expect(drafts(task(), task({ approver: 'ravi' }))).toMatchObject([
      { type: 'approver_changed', old: null, new: 'ravi' },
    ]);
    const carried = { serverWrite: { kind: 'bulk', id: 'c', reason: 'approver_carried' } };
    expect(drafts(task(), task({ approver: 'ravi', ...carried }))).toEqual([]);
  });
});

describe('whose approval a stored task waits for (KD-91)', () => {
  const waiting = task(parts('asha'));
  it.each<[string, Doc, typeof approval, string | null]>([
    ['the approver', waiting, approval, 'ravi'],
    [
      'the Owner while the approver can not',
      waiting,
      { ...approval, cannotApprove: ['ravi'] },
      'owner',
    ],
    ['its own approver', { ...waiting, approver: 'owner' }, approval, 'owner'],
    ['nobody without an approver', waiting, none, null],
    ['nobody while someone works on it', task(), approval, null],
    ['nobody when done', { ...waiting, ...inDone }, approval, null],
    ['nobody when archived', { ...waiting, archived: true }, approval, null],
    ['nobody when deleted', { ...waiting, deletedAt: 1 }, approval, null],
    ['nobody for a Linked task', { ...waiting, kind: 'mirror' }, approval, null],
  ])('%s', (_, t, project, expected) => {
    expect(waitingForOf(t, project)).toBe(expected);
  });
});
