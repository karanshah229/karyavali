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

  it('is filled in in every language', () => {
    for (const locale of LOCALES)
      for (const type of ['status_moved_tasks', 'completed_tasks'] as const) {
        const title = pushText({ ...base, type, statusName: 'X', locale })?.title ?? '';
        expect(title).toContain('Asha');
        expect(title).toContain('6');
        expect(title).not.toMatch(/[{}]/);
      }
  });
});
