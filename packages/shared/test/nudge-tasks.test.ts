import { describe, expect, it } from 'vitest';
import {
  INBOX_PUSH_CATEGORY,
  INBOX_SENTENCES,
  INBOX_TYPES,
  PROJECT_NUDGE_ROLES,
  canNudgeProject,
  nudgeTasksPlan,
  paths,
  projectNudgeBlocker,
  selectedNudgeEventKey,
  tasksNudgeEventKey,
  USER_OWNED_SUBCOLLECTIONS,
  type PlannedNudgeTask,
} from '../src';

const task = (id: string, over: Partial<PlannedNudgeTask> = {}): PlannedNudgeTask => ({
  id,
  kind: 'task',
  assigneeIds: ['a', 'b'],
  completion: { doneBy: {} },
  statusCategory: 'open',
  archived: false,
  deletedAt: null,
  ...over,
});

const onApp = (id: string) => id !== 'dormant';

describe('KD-49 nudge several tasks', () => {
  it('keeps open, live, unarchived tasks with someone left to nudge, one list per person', () => {
    const tasks = [
      task('t1'),
      task('t2', { assigneeIds: ['b'] }),
      task('done', { statusCategory: 'done' }),
      task('arch', { archived: true }),
      task('gone', { deletedAt: { seconds: 1 } }),
      task('moved', { movedTo: { projectId: 'p2' } }),
      task('linked', { kind: 'mirror' }),
      task('nobody', { assigneeIds: [] }),
      task('mine', { assigneeIds: ['me'] }),
      task('finished', { assigneeIds: ['a'], completion: { doneBy: { a: 1 } } }),
      task('t3', { statusCategory: 'in_progress', assigneeIds: ['me', 'a'] }),
    ];
    const plan = nudgeTasksPlan({ tasks, callerId: 'me', role: 'owner', isOnApp: onApp });
    expect(plan.tasks.map((t) => [t.task.id, t.recipientIds])).toEqual([
      ['t1', ['a', 'b']],
      ['t2', ['b']],
      ['t3', ['a']],
    ]);
    expect([...plan.recipients].map(([id, ts]) => [id, ts.map((t) => t.id)])).toEqual([
      ['a', ['t1', 't3']],
      ['b', ['t1', 't2']],
    ]);
    expect(plan.notOnApp.size).toBe(0);
  });

  it('leaves out tasks nudged today and duplicate ids', () => {
    const plan = nudgeTasksPlan({
      tasks: [task('t1'), task('t1'), task('t2')],
      callerId: 'me',
      role: 'member',
      isOnApp: onApp,
      nudgedTodayTaskIds: new Set(['t2']),
    });
    expect(plan.tasks.map((t) => t.task.id)).toEqual(['t1']);
    expect(plan.recipients.get('a')?.map((t) => t.id)).toEqual(['t1']);
  });

  it('splits people not on Karyavali (WhatsApp) from people on it', () => {
    const plan = nudgeTasksPlan({
      tasks: [
        task('t1', { assigneeIds: ['a', 'dormant'] }),
        task('t2', { assigneeIds: ['dormant'] }),
      ],
      callerId: 'me',
      role: 'owner',
      isOnApp: onApp,
    });
    expect(plan.tasks.map((t) => t.task.id)).toEqual(['t1']);
    expect(plan.notOnApp.get('dormant')?.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('checks every task with the KD-39 right and the server visibility check', () => {
    // A task-only assignee (no role) may nudge only the tasks they are assigned to.
    const plan = nudgeTasksPlan({
      tasks: [task('t1', { assigneeIds: ['x', 'a'] }), task('t2')],
      callerId: 'x',
      role: null,
      isOnApp: onApp,
    });
    expect(plan.tasks.map((t) => t.task.id)).toEqual(['t1']);
    const hidden = nudgeTasksPlan({
      tasks: [task('t1')],
      callerId: 'me',
      role: 'owner',
      isOnApp: onApp,
      canSee: (id) => id !== 'b',
    });
    expect(hidden.tasks[0]?.recipientIds).toEqual(['a']);
  });

  it('lets Owners and Members nudge everyone, once a day, with something to nudge', () => {
    expect(PROJECT_NUDGE_ROLES).toEqual(['owner', 'member']);
    expect(canNudgeProject('owner')).toBe(true);
    expect(canNudgeProject('member')).toBe(true);
    expect(canNudgeProject('viewer')).toBe(false);
    expect(canNudgeProject(null)).toBe(false);
    const plan = nudgeTasksPlan({
      tasks: [task('t1')],
      callerId: 'me',
      role: 'owner',
      isOnApp: onApp,
    });
    const empty = nudgeTasksPlan({ tasks: [], callerId: 'me', role: 'owner', isOnApp: onApp });
    const at = Date.UTC(2026, 11, 24, 14, 30);
    const base = { role: 'owner' as const, projectArchived: false, plan, state: null, nowMs: at };
    expect(projectNudgeBlocker(base)).toBeNull();
    expect(projectNudgeBlocker({ ...base, role: 'viewer' })).toBe('cannot_nudge');
    expect(projectNudgeBlocker({ ...base, role: null })).toBe('cannot_nudge');
    expect(projectNudgeBlocker({ ...base, projectArchived: true })).toBe('project_archived');
    expect(
      projectNudgeBlocker({ ...base, state: { dayKey: '2026-12-24', timeZone: 'Asia/Kolkata' } }),
    ).toBe('already_nudged');
    expect(
      projectNudgeBlocker({ ...base, state: { dayKey: '2026-12-23', timeZone: 'Asia/Kolkata' } }),
    ).toBeNull();
    expect(projectNudgeBlocker({ ...base, plan: empty })).toBe('no_tasks');
    // Only people not on Karyavali: still allowed (WhatsApp only).
    const whatsAppOnly = nudgeTasksPlan({
      tasks: [task('t1', { assigneeIds: ['dormant'] })],
      callerId: 'me',
      role: 'owner',
      isOnApp: onApp,
    });
    expect(projectNudgeBlocker({ ...base, plan: whatsAppOnly })).toBeNull();
  });

  it('has an Inbox type, sentences, the Reminders switch, a state path and an event key', () => {
    expect(INBOX_TYPES).toContain('nudged_tasks');
    expect(INBOX_PUSH_CATEGORY.nudged_tasks).toBe('reminders');
    expect(INBOX_SENTENCES.nudged_tasks).toBe('{actor} nudged you about {n} tasks in {project}');
    expect(INBOX_SENTENCES.nudged_tasks_one).toBe('{actor} nudged you about {task} in {project}');
    expect(paths.projectNudge('me', 'p1')).toBe('people/me/projectNudges/p1');
    expect(USER_OWNED_SUBCOLLECTIONS).toContain('projectNudges');
    expect(tasksNudgeEventKey('p1', 'me', '2026-12-24')).toBe('nudgetasks_p1_me_2026-12-24');
  });

  it('names a nudge of selected tasks by who, the day and the tasks (KD-61)', () => {
    expect(INBOX_SENTENCES.nudged_tasks_mixed).toBe('{actor} nudged you about {n} tasks');
    expect(selectedNudgeEventKey('me', '2026-12-24', 'abc')).toBe(
      'nudgeselected_me_2026-12-24_abc',
    );
  });
});
