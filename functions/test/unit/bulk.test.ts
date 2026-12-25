/** KD-48: how one bulk change's notifications are grouped per person. */
import { describe, expect, it } from 'vitest';
import { LOCALES } from '@karyavali/shared';
import { groupedEvent } from '../../src/notify/bulk';
import { pushText, type NotifyEvent } from '../../src/notify/plan';

const event = (taskId: string, o: Partial<NotifyEvent> = {}): NotifyEvent => ({
  type: 'status_moved',
  recipientId: 'bob',
  actorId: 'asha',
  projectId: 'P',
  taskId,
  meta: { taskTitle: taskId, projectName: 'Home', statusName: 'Doing' },
  ...o,
});

const base = { actorName: 'Asha', taskTitle: null, projectName: 'Home', taskCount: 6 };
it('counts the tasks', () => {
  expect(pushText({ ...base, type: 'status_moved_tasks', statusName: 'Done' })).toEqual({
    title: 'Asha moved 6 tasks to Done',
    body: 'Home',
  });
  expect(pushText({ ...base, type: 'status_moved_tasks' })?.title).toBe(
    'Asha changed the Status of 6 tasks',
  );
  expect(pushText({ ...base, type: 'completed_tasks', projectName: null })).toEqual({
    title: 'Asha completed 6 tasks',
    body: '',
  });
});

describe('groupedEvent', () => {
  it('leaves a single task as today’s ordinary notification', () => {
    const one = event('t1');
    expect(groupedEvent([one])).toBe(one);
  });

  it('makes one row for several tasks, naming what they share', () => {
    expect(groupedEvent([event('t1'), event('t2')])).toEqual({
      type: 'status_moved_tasks',
      recipientId: 'bob',
      actorId: 'asha',
      projectId: 'P',
      taskId: null,
      meta: { taskCount: 2, projectName: 'Home', statusName: 'Doing' },
    });
    const other = event('t2', {
      projectId: 'Q',
      meta: { projectName: 'Work', statusName: 'Next' },
    });
    expect(groupedEvent([event('t1'), other])).toMatchObject({
      projectId: null,
      meta: { taskCount: 2, projectName: null, statusName: null },
    });
  });

  it('says completed only when every task was', () => {
    const done = (id: string) => event(id, { type: 'completed' });
    expect(groupedEvent([done('t1'), done('t2')]).type).toBe('completed_tasks');
    expect(groupedEvent([done('t1'), event('t2')]).type).toBe('status_moved_tasks');
  });
});

describe('push text', () => {
  it('is filled in in every language', () => {
    for (const locale of LOCALES)
      for (const type of ['status_moved_tasks', 'completed_tasks', 'assigned_tasks'] as const) {
        const title = pushText({ ...base, type, statusName: 'X', locale })?.title ?? '';
        expect(title).toContain('Asha');
        expect(title).toContain('6');
        expect(title).not.toMatch(/[{}]/);
      }
  });
});

describe('assignee changes (KD-59)', () => {
  const people = (type: NotifyEvent['type'], taskId: string) => ({ ...event(taskId), type });
  it('has one kind of row for tasks given to you, taken from you, and left by someone', () => {
    const given = groupedEvent([people('assigned', 't1'), people('assigned', 't2')]);
    expect(given.type).toBe('assigned_tasks');
    expect(given.meta.taskCount).toBe(2);
    expect(groupedEvent([people('unassigned', 't1'), people('unassigned', 't2')]).type).toBe(
      'unassigned_tasks',
    );
    expect(
      groupedEvent([people('unassigned_self', 't1'), people('unassigned_self', 't2')]).type,
    ).toBe('unassigned_self_tasks');
    // The actor took you off one and themselves off another you made: still one row.
    const mixed = groupedEvent([people('unassigned', 't1'), people('unassigned_self', 't2')]);
    expect(mixed).toMatchObject({ type: 'unassigned_tasks', meta: { mixed: true, taskCount: 2 } });
  });

  it('pushes only the tasks given to you', () => {
    expect(pushText({ ...base, type: 'assigned_tasks' })?.title).toBe('Asha assigned you 6 tasks');
    expect(pushText({ ...base, type: 'unassigned_tasks' })).toBeNull();
    expect(pushText({ ...base, type: 'unassigned_self_tasks' })).toBeNull();
  });
});

describe('moved tasks (KD-62)', () => {
  it('says where they went, once per person', () => {
    const moved = (taskId: string): NotifyEvent => ({
      ...event(taskId),
      type: 'moved_project',
      projectId: 'B',
      meta: { taskTitle: taskId, projectName: 'Office', toProjectName: 'Garden' },
    });
    expect(groupedEvent([moved('t1'), moved('t2')])).toMatchObject({
      type: 'moved_tasks',
      projectId: 'B',
      taskId: null,
      meta: { taskCount: 2, projectName: 'Office', toProjectName: 'Garden' },
    });
  });
});
