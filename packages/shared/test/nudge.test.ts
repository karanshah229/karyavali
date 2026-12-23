import { describe, expect, it } from 'vitest';
import {
  INBOX_PUSH_CATEGORY,
  INBOX_SENTENCES,
  INBOX_TYPES,
  nudgeBlocker,
  nudgedToday,
  nudgeEventKey,
  nudgeTargets,
  paths,
  USER_OWNED_SUBCOLLECTIONS,
  type NudgeTask,
} from '../src';

const task = (over: Partial<NudgeTask> = {}): NudgeTask => ({
  kind: 'task',
  creatorId: 'me',
  assigneeIds: ['a', 'b'],
  completion: { doneBy: {} },
  statusCategory: 'open',
  archived: false,
  deletedAt: null,
  ...over,
});

describe('KD-39 nudge', () => {
  it('targets assignees except the caller and people who did their part', () => {
    expect(nudgeTargets(task(), 'me')).toEqual(['a', 'b']);
    expect(nudgeTargets(task({ assigneeIds: ['me', 'a', 'a'] }), 'me')).toEqual(['a']);
    expect(nudgeTargets(task({ completion: { doneBy: { a: 1 } } }), 'me')).toEqual(['b']);
    expect(nudgeTargets(task({ completion: null }), 'me')).toEqual(['a', 'b']);
  });

  it('only the creator nudges an open, live task of its own with someone to nudge', () => {
    expect(nudgeBlocker(task(), 'me')).toBeNull();
    expect(nudgeBlocker(null, 'me')).toBe('not_found');
    expect(nudgeBlocker(task({ deletedAt: { seconds: 1 } }), 'me')).toBe('not_found');
    expect(nudgeBlocker(task({ movedTo: { projectId: 'p2' } }), 'me')).toBe('not_found');
    expect(nudgeBlocker(task({ kind: 'mirror' }), 'me')).toBe('linked_task');
    expect(nudgeBlocker(task(), 'a')).toBe('not_creator');
    expect(nudgeBlocker(task({ statusCategory: 'done' }), 'me')).toBe('not_open');
    expect(nudgeBlocker(task({ statusCategory: 'in_progress' }), 'me')).toBeNull();
    expect(nudgeBlocker(task({ archived: true }), 'me')).toBe('not_open');
    expect(nudgeBlocker(task({ assigneeIds: [] }), 'me')).toBe('no_assignees');
    expect(nudgeBlocker(task({ assigneeIds: ['me'] }), 'me')).toBe('no_assignees');
    expect(nudgeBlocker(task({ assigneeIds: ['a'], completion: { doneBy: { a: 1 } } }), 'me')).toBe(
      'no_assignees',
    );
  });

  it('counts one nudge per day in the time zone it was sent in', () => {
    // 2026-12-24 20:00 in Kolkata = 14:30 UTC.
    const at = Date.UTC(2026, 11, 24, 14, 30);
    const state = { dayKey: '2026-12-24', timeZone: 'Asia/Kolkata' };
    expect(nudgedToday(state, at)).toBe(true);
    // 23:59 Kolkata, still the same day.
    expect(nudgedToday(state, Date.UTC(2026, 11, 24, 18, 29))).toBe(true);
    // 00:00 Kolkata on the 25th.
    expect(nudgedToday(state, Date.UTC(2026, 11, 24, 18, 30))).toBe(false);
    expect(nudgedToday(null, at)).toBe(false);
    expect(nudgedToday({ dayKey: undefined as never, timeZone: 'UTC' }, at)).toBe(false);
  });

  it('has an Inbox type, a sentence, the Reminders push switch, a path and an event key', () => {
    expect(INBOX_TYPES).toContain('nudged');
    expect(INBOX_PUSH_CATEGORY.nudged).toBe('reminders');
    expect(INBOX_SENTENCES.nudged).toBe('{actor} nudged you: {task}');
    expect(paths.nudge('p1', 't1')).toBe('people/p1/nudges/t1');
    expect(USER_OWNED_SUBCOLLECTIONS).toContain('nudges');
    expect(nudgeEventKey('t1', '2026-12-24')).toBe('nudge_t1_2026-12-24');
  });
});
