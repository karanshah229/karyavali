/** KD-86: what onTaskWrite keeps on a repeating task. */
import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { buildRecurrence, dateOnlyInstantMs, presetRule, type Recurrence } from '@karyavali/shared';
import { diffTask, type DocData } from '../../src/audit/diff';
import { endsHere, planRepeatFixes } from '../../src/tasks/repeat-plan';

const at = (s: string) => Date.parse(`${s}+05:30`);
const ts = (s: string) => Timestamp.fromMillis(at(s));
const due = (day: string) => ({
  dueAt: Timestamp.fromMillis(dateOnlyInstantMs(day)),
  dueHasTime: false,
  dueDate: day,
});
/** Every Friday; 4 December 2026 is one. Without `on`, as older apps write it. */
function fridays(on?: string, over: Partial<Recurrence> = {}): Recurrence {
  const d = { dueAtMs: dateOnlyInstantMs('2026-12-04'), dueHasTime: false, dueDate: '2026-12-04' };
  const r = buildRecurrence({
    rule: presetRule('weekly', d, 'Asia/Kolkata'),
    due: d,
    seriesId: 'T',
  });
  return { ...r, ...over, anchor: { ...r.anchor, ...(on ? { on } : {}) } };
}
const open = (o: DocData = {}): DocData => ({ kind: 'task', statusCategory: 'open', ...o });
const done = (o: DocData = {}): DocData => ({ ...open(o), statusCategory: 'done' });
const plan = (before: DocData | null, task: DocData, when: string, noDueDate = true) =>
  planRepeatFixes(before, task, { atMs: at(when), noDueDate });

const noDate = { dueAt: null, dueHasTime: false, dueDate: null };
const waits = {
  nextRepeatAt: ts('2026-12-11T00:00:00'),
  nextRepeatFrom: ts('2026-12-04T10:00:00'),
};

describe('the schedule day', () => {
  const recurrence = fridays();
  it('is the day the repeat was set, or that of a due date that is removed', () => {
    expect(plan(open(), open({ recurrence }), '2026-12-02T10:00:00')).toEqual({
      'recurrence.anchor.on': '2026-12-02',
    });
    expect(
      plan(open({ ...due('2026-12-04'), recurrence }), open({ recurrence }), '2026-12-02T10:00:00'),
    ).toEqual({ 'recurrence.anchor.on': '2026-12-04' });
  });

  it('stays, also when an older app writes the repeat without it', () => {
    const before = open({ recurrence: fridays('2026-12-04') });
    expect(
      plan(before, open({ recurrence: fridays('2026-12-04') }), '2026-12-09T10:00:00'),
    ).toEqual({});
    expect(plan(before, open({ recurrence }), '2026-12-09T10:00:00')).toEqual({
      'recurrence.anchor.on': '2026-12-04',
    });
  });

  it('that the app sets while it removes the date wins', () => {
    const before = open({ ...due('2026-12-04'), recurrence });
    const after = open({ recurrence: fridays('2026-12-18') });
    expect(plan(before, after, '2026-12-02T10:00:00')).toEqual({});
  });
});

describe('a due date with a repeat', () => {
  const dated = open({ ...due('2026-12-04'), recurrence: fridays() });
  it('stays until the dates are removed for everyone', () => {
    expect(plan(open(), dated, '2026-12-02T10:00:00', false)).toEqual({});
  });
  it('is taken off afterwards, and its day kept', () => {
    const off = { ...noDate, 'recurrence.anchor.on': '2026-12-04' };
    expect(plan(open(), dated, '2026-12-02T10:00:00')).toEqual(off);
    expect(plan(null, dated, '2026-12-02T10:00:00')).toEqual(off);
    // Set and finished before the server got to it.
    expect(plan(open(), { ...dated, statusCategory: 'done' }, '2026-12-04T10:00:00')).toEqual({
      ...off,
      ...waits,
    });
  });
  it('stays on what was finished earlier, repeats no more, or is deleted', () => {
    const finished = { ...dated, statusCategory: 'done' };
    expect(plan(finished, { ...finished, title: 'New' }, '2026-12-09T10:00:00')).toEqual({});
    expect(plan(null, finished, '2026-12-09T10:00:00')).toEqual({});
    for (const o of [{ nextTaskId: 'T_r1' }, { lastOne: true }])
      expect(
        plan(open(), { ...dated, recurrence: fridays(undefined, o) }, '2026-12-02T10:00:00'),
      ).toEqual({});
    expect(plan(dated, { ...dated, deletedAt: 1 }, '2026-12-02T10:00:00')).toEqual({});
    expect(plan(null, { ...dated, recurrence: null }, '2026-12-02T10:00:00')).toEqual({});
  });
  it('leaves a repeat it cannot read alone', () => {
    const recurrence = { ...fridays(), tz: 'Nowhere/City' };
    expect(plan(open(), open({ recurrence }), '2026-12-02T10:00:00')).toEqual({});
    expect(plan(open(), done({ recurrence: { freq: 'daily' } }), '2026-12-02T10:00:00')).toEqual(
      {},
    );
  });
});

describe('waiting for the next one', () => {
  const recurrence = fridays('2026-12-04');
  const waiting = done({ recurrence, ...waits });
  it('starts when it is finished', () => {
    expect(plan(open({ recurrence }), done({ recurrence }), '2026-12-04T10:00:00')).toEqual(waits);
    expect(plan(waiting, { ...waiting, title: 'New' }, '2026-12-05T10:00:00')).toEqual({});
  });
  it('ends when it is reopened, deleted or stopped', () => {
    const cleared = { nextRepeatAt: null, nextRepeatFrom: null };
    expect(plan(waiting, { ...waiting, statusCategory: 'open' }, '2026-12-05T10:00:00')).toEqual(
      cleared,
    );
    expect(plan(waiting, { ...waiting, deletedAt: 1 }, '2026-12-05T10:00:00')).toEqual(cleared);
    expect(plan(waiting, { ...waiting, recurrence: null }, '2026-12-05T10:00:00')).toEqual(cleared);
  });
  it('goes on when it is archived', () => {
    expect(plan(waiting, { ...waiting, archived: true }, '2026-12-05T10:00:00')).toEqual({});
  });
  it('is worked out again from the day it was finished when the repeat changes', () => {
    const daily = fridays('2026-12-04', { freq: 'daily', byWeekday: [] });
    expect(plan(waiting, { ...waiting, recurrence: daily }, '2026-12-08T10:00:00')).toEqual({
      nextRepeatAt: ts('2026-12-05T00:00:00'),
    });
  });
  it('counts the last time it was finished, whatever order the events come in', () => {
    const later = plan(open({ recurrence }), waiting, '2026-12-12T10:00:00');
    expect(later).toEqual({
      nextRepeatAt: ts('2026-12-18T00:00:00'),
      nextRepeatFrom: ts('2026-12-12T10:00:00'),
    });
    expect(plan(open({ recurrence }), { ...waiting, ...later }, '2026-12-04T10:00:00')).toEqual({});
  });
  it('is left to the job once the next one exists', () => {
    const made = { ...waiting, recurrence: fridays('2026-12-04', { nextTaskId: 'T_r1' }) };
    expect(plan(waiting, made, '2026-12-11T00:10:00')).toEqual({});
  });
  it('the last one waits for nothing', () => {
    const ends = { type: 'after' as const, on: null, count: 1 };
    const last = done({ recurrence: fridays('2026-12-04', { ends }) });
    expect(plan(open(), last, '2026-12-04T10:00:00')).toEqual({});
    expect(endsHere(last, at('2026-12-04T10:00:00'))).toBe(true);
    expect(endsHere({ ...last, statusCategory: 'open' }, at('2026-12-04T10:00:00'))).toBe(false);
    expect(endsHere(waiting, at('2026-12-04T10:00:00'))).toBe(false);
  });
});

describe('History', () => {
  const dated = open({ ...due('2026-12-04'), recurrence: fridays() });
  const off = { ...dated, ...noDate, recurrence: fridays('2026-12-04') };
  it('says that a date was taken off, but not that the repeat changed', () => {
    expect(diffTask(dated, off).map((d) => d.field)).toEqual(['dueAt']);
  });
  it('is silent about the job that takes them off all tasks, and its undo', () => {
    for (const reason of ['repeat_dates_removed', 'repeat_dates_restored'])
      expect(
        diffTask(dated, { ...off, serverWrite: { kind: 'system', id: reason, reason } }),
      ).toEqual([]);
  });
  it('is silent about waiting', () => {
    expect(
      diffTask(done({ recurrence: fridays() }), done({ recurrence: fridays(), ...waits })),
    ).toEqual([]);
  });
});
