import { describe, expect, it } from 'vitest';
import {
  accountApproverOf,
  approverOf,
  buildNewTask,
  bulkTargetColumn,
  completeTask,
  decidingApprover,
  defaultColumns,
  isWaitingForApproval,
  mayChooseApprover,
  mayFinish,
  mayMoveOut,
  moveTask,
  NO_APPROVER,
  nudgeBlocker,
  nudgeTargets,
  planBulk,
  planBulkMove,
  planBulkNudge,
  planRuleActions,
  sendBackTask,
  resolvePrefs,
  setAccountApprover,
  setTaskApprover,
  updateProjectSettings,
  waitingApprover,
  type BulkItem,
  type Completion,
  type Role,
} from '../src';

const columns = defaultColumns();
const idOf = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const open = idOf('open');
const done = idOf('done');

const project = {
  columns,
  ownerId: 'owner',
  memberIds: ['owner', 'ravi', 'asha', 'viewer'],
  cannotApprove: ['viewer'],
  approver: 'ravi' as string | null,
};
const task = (over: Record<string, unknown> = {}) => ({
  kind: 'task' as const,
  columnId: open,
  statusCategory: 'open' as const,
  assigneeIds: ['asha'],
  completion: { mode: 'any', doneBy: {} } as Completion<number>,
  creatorId: 'owner',
  ...over,
});
const finished = (over: Record<string, unknown> = {}) =>
  task({ completion: { mode: 'any', doneBy: { asha: 1 } }, ...over });

describe('approverOf: the nearest level that says something', () => {
  it.each([
    ['nobody anywhere', undefined, undefined, undefined, null],
    ['the account', undefined, undefined, 'acc', { personId: 'acc', level: 'account' }],
    ['the project over the account', null, 'pro', 'acc', { personId: 'pro', level: 'project' }],
    ['the task over the project', 'tas', 'pro', 'acc', { personId: 'tas', level: 'task' }],
    ['No approver on the task', NO_APPROVER, 'pro', 'acc', null],
    ['No approver on the project', undefined, NO_APPROVER, 'acc', null],
    [
      'a person on the task below No approver',
      'tas',
      NO_APPROVER,
      null,
      { personId: 'tas', level: 'task' },
    ],
  ])('%s', (_name, onTask, onProject, ownerApprover, expected) => {
    expect(approverOf({ approver: onTask }, { approver: onProject, ownerApprover })).toEqual(
      expected,
    );
  });

  it('a Linked task follows its original', () => {
    expect(approverOf({ kind: 'mirror' }, project)).toBeNull();
  });
});

describe('who decides now', () => {
  it('the named person, and then nobody else, the Owner included', () => {
    expect(decidingApprover(task(), project)).toBe('ravi');
    expect(mayFinish(task(), project, 'ravi')).toBe(true);
    expect(mayFinish(task(), project, 'owner')).toBe(false);
    expect(mayFinish(task(), project, 'asha')).toBe(false);
  });
  it.each(['viewer', 'left'])('the Owner while %s is named', (approver) => {
    const p = { ...project, approver };
    expect(decidingApprover(task(), p)).toBe('owner');
    expect(mayFinish(task(), p, 'owner')).toBe(true);
    expect(mayFinish(task(), p, approver)).toBe(false);
  });
  it('everybody without an approver', () => {
    expect(mayFinish(task(), { ...project, approver: null }, 'asha')).toBe(true);
    expect(mayFinish(task({ approver: NO_APPROVER }), project, 'asha')).toBe(true);
  });
});

describe('waiting', () => {
  it('is finished, with an approver, and not done', () => {
    expect(isWaitingForApproval(finished(), project)).toBe(true);
    expect(isWaitingForApproval(task(), project)).toBe(false);
    expect(isWaitingForApproval(finished({ statusCategory: 'done' }), project)).toBe(false);
    expect(isWaitingForApproval(finished(), { ...project, approver: null })).toBe(false);
  });
  it('needs every part in "Everyone completes"', () => {
    const both = {
      assigneeIds: ['asha', 'ravi'],
      completion: { mode: 'all', doneBy: { asha: 1 } },
    };
    expect(isWaitingForApproval(task(both), project)).toBe(false);
  });
  it('waits for the person who decides: the Owner while the named one cannot', () => {
    expect(waitingApprover(finished(), project)).toBe('ravi');
    expect(waitingApprover(finished(), { ...project, cannotApprove: ['ravi'] })).toBe('owner');
    expect(waitingApprover(task(), project)).toBeNull();
    expect(waitingApprover(finished({ statusCategory: 'done' }), project)).toBeNull();
  });
  it('a nudge goes to the approver, not to the assignees (KD-91)', () => {
    const t = { ...finished({ assigneeIds: ['asha', 'dev'] }), waitingFor: 'ravi' };
    expect(nudgeTargets(t, 'owner')).toEqual(['ravi']);
    expect(nudgeTargets(t, 'asha')).toEqual(['ravi']);
    expect(nudgeTargets(t, 'ravi')).toEqual([]);
    expect(nudgeBlocker(t, 'asha', null)).toBeNull();
    expect(nudgeBlocker(t, 'ravi', 'member')).toBe('no_assignees');
  });
});

describe('choosing the approver of one task', () => {
  const t = (over = {}) => ({ creatorId: 'ravi', assigneeIds: ['asha'], ...over });
  const none = { ...project, approver: null };
  it.each([
    ['the Owner', 'owner', t(), project, true],
    ['its creator while nobody above names one', 'ravi', t(), none, true],
    ['its creator below No approver', 'ravi', t(), { ...project, approver: NO_APPROVER }, true],
    ['its creator when the project names one', 'ravi', t(), project, false],
    ['a creator assigned to it', 'ravi', t({ assigneeIds: ['ravi'] }), none, false],
    ['a creator assigned above it', 'ravi', t({ inheritedIds: ['ravi'] }), none, false],
    ['a creator outside the project', 'gone', t({ creatorId: 'gone' }), none, false],
    ['someone else', 'asha', t({ assigneeIds: [] }), none, false],
    [
      'its creator, their own choice',
      'ravi',
      t({ approver: 'asha', approverBy: 'ravi' }),
      none,
      true,
    ],
    [
      'its creator over the Owner',
      'ravi',
      t({ approver: 'asha', approverBy: 'owner' }),
      none,
      false,
    ],
    [
      'the Owner over its creator',
      'owner',
      t({ approver: 'asha', approverBy: 'ravi' }),
      none,
      true,
    ],
  ])('%s: %#', (_name, person, on, p, may) => {
    expect(mayChooseApprover(on, p, person)).toBe(may);
  });
  it('writes a person, none, or the level above', () => {
    expect(setTaskApprover('owner', 'ravi', 1)).toMatchObject({
      approver: 'ravi',
      approverBy: 'owner',
    });
    expect(setTaskApprover('owner', null, 1)).toMatchObject({ approver: null });
    expect(updateProjectSettings('owner', { approver: NO_APPROVER }, 1)).toMatchObject({
      approver: 'none',
    });
    expect(() => setTaskApprover('owner', 'a/b', 1)).toThrow();
  });
});

describe('finishing', () => {
  const base = { project, order: 'a5' };
  it('someone else: only their part, and the task stays', () => {
    const complete = completeTask({ ...base, task: task(), actorId: 'asha' }, 5);
    expect(complete).toEqual({
      'completion.doneBy.asha': 5,
      lastModifiedBy: 'asha',
      updatedAt: 5,
    });
    expect(moveTask({ ...base, task: task(), columnId: done, actorId: 'owner' }, 5)).toEqual({
      'completion.doneBy.owner': 5,
      lastModifiedBy: 'owner',
      updatedAt: 5,
    });
  });
  it('the approver: done, and no part of theirs when others finished', () => {
    const own = completeTask({ ...base, task: task(), actorId: 'ravi' }, 5);
    expect(own).toMatchObject({ columnId: done, 'completion.doneBy.ravi': 5 });
    for (const patch of [
      completeTask({ ...base, task: finished(), actorId: 'ravi' }, 5),
      moveTask({ ...base, task: finished(), columnId: done, actorId: 'ravi' }, 5),
    ]) {
      expect(patch).toMatchObject({ columnId: done, statusCategory: 'done' });
      expect(Object.keys(patch).filter((k) => k.startsWith('completion'))).toEqual([]);
    }
  });
  it('between two Statuses that count as done is free', () => {
    const second = { ...columns.find((c) => c.id === done)!, id: 'done2', order: 'z9' };
    const p = { ...project, columns: [...columns, second] };
    const patch = moveTask(
      {
        project: p,
        task: finished({ statusCategory: 'done' }),
        columnId: 'done2',
        order: 'a5',
        actorId: 'asha',
      },
      5,
    );
    expect(patch).toMatchObject({ columnId: 'done2' });
  });
  it('sending back clears every part and keeps the reason', () => {
    expect(sendBackTask('ravi', '  the oven ', 5)).toEqual({
      'completion.doneBy': {},
      sentBack: { by: 'ravi', at: 5, reason: 'the oven' },
      lastModifiedBy: 'ravi',
      updatedAt: 5,
    });
    expect(sendBackTask('ravi', ' ', 5)).toMatchObject({ sentBack: { reason: null } });
    expect(() => sendBackTask('ravi', 'x'.repeat(501), 5)).toThrow();
  });
  it('a task made straight in Done starts in the first Status, except by the approver', () => {
    const make = (creatorId: string, over = {}) =>
      buildNewTask({ project, title: 'T', columnId: done, order: 'a0', creatorId, ...over }, 5);
    expect(make('asha')).toMatchObject({ columnId: open, completion: { doneBy: {} } });
    expect(make('ravi')).toMatchObject({ columnId: done });
    expect('approver' in make('asha')).toBe(false);
  });
});

describe('several tasks at once', () => {
  const item = (over: Record<string, unknown> = {}, role: Role = 'member', id = 't') =>
    ({ task: { ...task(over), id, projectId: 'p' }, role, project }) as unknown as BulkItem;
  const names = (list: BulkItem[]) => list.map((i) => i.task.id);

  it('sends open tasks for approval and leaves those that wait already', () => {
    const items = [
      item({}, 'member', 'open'),
      item({ completion: { mode: 'any', doneBy: { asha: 1 } } }, 'member', 'waits'),
    ];
    for (const plan of [
      planBulk('complete', items, { pid: 'asha' }),
      planBulk('status', items, { pid: 'asha', columnId: done }),
    ]) {
      expect(names(plan.change)).toEqual(['open']);
      expect(names(plan.forApproval)).toEqual(['open']);
      expect(names(plan.same)).toEqual(['waits']);
    }
    expect(bulkTargetColumn('complete', items[0]!, 'asha')).toBeNull();
    expect(bulkTargetColumn('status', items[0]!, 'asha', done)).toBeNull();
  });
  it('approves them all for the approver', () => {
    const both = {
      assigneeIds: ['asha', 'x'],
      completion: { mode: 'all', doneBy: { asha: 1, x: 1 } },
    };
    const plan = planBulk('complete', [item(both)], { pid: 'ravi' });
    expect(plan).toMatchObject({ skipped: [], forApproval: [] });
    expect(plan.change).toHaveLength(1);
    expect(bulkTargetColumn('complete', item(both), 'ravi')).toBe(done);
  });
  it('does not offer "Complete for everyone" to others', () => {
    const both = { assigneeIds: ['asha', 'x'], completion: { mode: 'all', doneBy: {} } };
    const mine = planBulk('status', [item(both)], { pid: 'asha', columnId: done });
    expect(mine).toMatchObject({ forEveryone: [], forApproval: [] });
    expect(mine.change).toHaveLength(1);
    expect(
      planBulk('status', [item(both)], { pid: 'owner', columnId: done }).skipped,
    ).toMatchObject([{ reason: 'not_your_part' }]);
    expect(
      planBulk('status', [item(both)], { pid: 'ravi', columnId: done }).forEveryone,
    ).toHaveLength(1);
  });
  it('only the approver and the Owner take it to another project', () => {
    expect(planBulkMove([item()], { pid: 'asha' }).skipped).toMatchObject([
      { reason: 'needs_approver' },
    ]);
    expect(planBulkMove([item({}, 'owner')], { pid: 'owner' }).change).toHaveLength(1);
    expect(mayMoveOut(task(), project, 'ravi')).toBe(true);
  });
  it('nudges the approver about a task that waits, and skips it for them (KD-91)', () => {
    const waits = item({
      assigneeIds: ['asha', 'x'],
      completion: { mode: 'any', doneBy: { asha: 1 } },
    });
    const plan = (pid: string) =>
      planBulkNudge([waits], { pid, isOnApp: () => true, nudgedToday: new Set() });
    expect([...plan('owner').recipients.keys()]).toEqual(['ravi']);
    expect(plan('ravi').skipped).toMatchObject([{ reason: 'nobody_to_nudge' }]);
  });
});

describe('rules', () => {
  const run = (p: object, on: object, columnId: string) =>
    planRuleActions([{ kind: 'move', value: columnId }], on, {
      columns,
      tags: {},
      memberIds: project.memberIds,
      causeActorId: 'ravi',
      todayKey: '2026-12-27',
      timeZone: 'UTC',
      ...p,
    });
  it('never finish a task that has an approver, whoever started them', () => {
    const plan = run({ approver: 'ravi' }, task(), done);
    expect(plan.skipped).toEqual([{ kind: 'move', reason: 'needs_approval' }]);
    expect(plan.change).toEqual({});
  });
  it('still move it elsewhere, and finish one without an approver', () => {
    expect(run({ approver: 'ravi' }, task(), idOf('in_progress')).applied).toHaveLength(1);
    expect(run({ approver: 'ravi' }, task({ approver: NO_APPROVER }), done).applied).toHaveLength(
      1,
    );
  });
});

describe('the account', () => {
  it('names a person or nobody; No approver is the same as nobody', () => {
    expect(setAccountApprover('ravi', 1)).toEqual({ approver: 'ravi', updatedAt: 1 });
    expect(setAccountApprover(null, 1).approver).toBeNull();
    expect(setAccountApprover(NO_APPROVER, 1).approver).toBeNull();
    expect(() => setAccountApprover('a/b')).toThrow();
    for (const approver of [undefined, null, '', 3, NO_APPROVER])
      expect(accountApproverOf({ approver })).toBeNull();
    expect(resolvePrefs({ approver: 'ravi' }).approver).toBe('ravi');
    expect(resolvePrefs(null).approver).toBeNull();
  });
});
