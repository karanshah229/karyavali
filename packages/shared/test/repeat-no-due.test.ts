/** KD-86: repeats without a due date. */
import { describe, expect, it } from 'vitest';
import {
  buildRecurrence,
  dateOnlyInstantMs,
  followingRecurrence,
  nextRepeatDay,
  nextRepeatStart,
  parseYmd,
  recurrenceRuleOf,
  repeatDayStart,
  setRepeat,
  stillRepeats,
  ymdKey,
  type Recurrence,
  type RecurrenceRule,
  type Ymd,
} from '../src';

const IN = 'Asia/Kolkata';
const ymd = (key: string) => parseYmd(key) as Ymd;

/** A repeat that stands for the day `on`. */
function repeat(on: string, rule: Partial<RecurrenceRule> = {}, index = 0): Recurrence {
  return buildRecurrence({
    rule: {
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      monthMode: 'day',
      ends: { type: 'never', on: null, count: null },
      basis: 'due',
      tz: IN,
      ...rule,
    },
    due: { dueAtMs: dateOnlyInstantMs(on), dueHasTime: false, dueDate: on },
    seriesId: 'T',
    index,
    withoutDue: true,
  });
}
/** The next day after finishing at `at` (India time unless it says otherwise). */
function next(r: Recurrence, at: string): string | null {
  const day = nextRepeatDay(r, Date.parse(at.includes('T') ? at : `${at}T09:00:00+05:30`));
  return day && ymdKey(day);
}

describe('the day of the next one', () => {
  it('every day: the day after it was finished, however late', () => {
    const r = repeat('2026-12-07');
    expect(r.anchor.on).toBe('2026-12-07');
    expect(next(r, '2026-12-07')).toBe('2026-12-08');
    expect(next(r, '2026-12-10')).toBe('2026-12-11');
    // Counted in the repeat's zone: 23:30 and 00:30 in India.
    expect(next(r, '2026-12-07T18:00:00Z')).toBe('2026-12-08');
    expect(next(r, '2026-12-07T19:00:00Z')).toBe('2026-12-09');
  });

  it('every three days keeps its days when finished late', () => {
    expect(next(repeat('2026-12-01', { interval: 3 }), '2026-12-05')).toBe('2026-12-07');
  });

  it('a Friday task stays on Fridays, also finished early', () => {
    const r = repeat('2027-01-01', { freq: 'weekly', byWeekday: ['fri'] });
    expect(next(r, '2026-12-30')).toBe('2027-01-08');
    expect(next(r, '2027-01-01')).toBe('2027-01-08');
    expect(next(r, '2027-01-12')).toBe('2027-01-15');
  });

  it('every two weeks on Monday counts from its own week', () => {
    const r = repeat('2026-12-07', { freq: 'weekly', interval: 2, byWeekday: ['mon'] });
    expect(next(r, '2026-12-07')).toBe('2026-12-21');
    expect(next(r, '2026-12-16')).toBe('2026-12-21');
    expect(next(r, '2026-12-21')).toBe('2027-01-04');
  });

  it('month end: the 31st is the last day of a short month and comes back', () => {
    const r = repeat('2027-01-31', { freq: 'monthly' });
    expect(next(r, '2027-01-31')).toBe('2027-02-28');
    const february = followingRecurrence(r, 'T', null, '2027-02-28');
    expect(next(february, '2027-02-28')).toBe('2027-03-31');
    const leap = repeat('2028-02-29', { freq: 'yearly' });
    expect(next(leap, '2028-03-01')).toBe('2029-02-28');
  });

  it('counting from the completion date', () => {
    expect(next(repeat('2026-12-01', { interval: 10, basis: 'completion' }), '2026-12-05')).toBe(
      '2026-12-15',
    );
    expect(
      next(
        repeat('2026-12-07', { freq: 'weekly', byWeekday: ['mon'], basis: 'completion' }),
        '2026-12-09',
      ),
    ).toBe('2026-12-14');
  });

  it('both ends', () => {
    const on = repeat('2026-12-07', { ends: { type: 'on', on: '2026-12-09', count: null } });
    expect(next(on, '2026-12-08')).toBe('2026-12-09');
    expect(next(on, '2026-12-09')).toBeNull();
    const ends = { type: 'after' as const, on: null, count: 3 };
    expect(next(repeat('2026-12-07', { ends }, 1), '2026-12-07')).toBe('2026-12-08');
    expect(next(repeat('2026-12-07', { ends }, 2), '2026-12-07')).toBeNull();
  });

  it('without a schedule day it counts from the day it was finished', () => {
    const r = repeat('2026-12-07');
    delete r.anchor.on;
    expect(next(r, '2026-12-09')).toBe('2026-12-10');
  });
});

describe('when a day starts', () => {
  it('at midnight of the zone, on both sides of a clock change', () => {
    const at = (day: string, tz: string) => new Date(repeatDayStart(ymd(day), tz)).toISOString();
    expect(at('2026-12-08', IN)).toBe('2026-12-07T18:30:00.000Z');
    expect(at('2027-03-28', 'Europe/Berlin')).toBe('2027-03-27T23:00:00.000Z');
    expect(at('2027-03-29', 'Europe/Berlin')).toBe('2027-03-28T22:00:00.000Z');
  });

  it('is on that very day where the clocks skip midnight', () => {
    for (const [tz, year] of [
      ['Africa/Cairo', 2026],
      ['America/Santiago', 2026],
      ['America/Havana', 2026],
      ['Asia/Beirut', 2026],
    ] as const)
      for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year + 1, 0, 1); t += 86_400_000) {
        const day = new Date(t).toISOString().slice(0, 10);
        const local = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(
          repeatDayStart(ymd(day), tz),
        );
        expect(`${tz} ${local}`).toBe(`${tz} ${day}`);
      }
  });
});

it('a start date moves by as many days as the schedule', () => {
  const r = repeat('2026-12-07');
  const start = { startAtMs: dateOnlyInstantMs('2026-12-05'), startHasTime: false };
  expect(nextRepeatStart(r, start, ymd('2026-12-10'))).toEqual({
    startAtMs: dateOnlyInstantMs('2026-12-08'),
    startHasTime: false,
    startDate: '2026-12-08',
  });
  const timed = { startAtMs: Date.parse('2026-12-07T08:00:00+05:30'), startHasTime: true };
  expect(nextRepeatStart(r, timed, ymd('2026-12-08'))).toEqual({
    startAtMs: Date.parse('2026-12-08T08:00:00+05:30'),
    startHasTime: true,
    startDate: null,
  });
  expect(nextRepeatStart(r, {}, ymd('2026-12-08')).startAtMs).toBeNull();
});

it('the schedule day is no change of the repeat, and only goes along without a due date', () => {
  const r = repeat('2026-12-07');
  expect(recurrenceRuleOf(r)).toEqual(recurrenceRuleOf(repeat('2026-12-07', {}, 4)));
  const moved = { ...r, anchor: { ...r.anchor, on: '2026-12-09' } };
  expect(recurrenceRuleOf(moved)).toEqual(recurrenceRuleOf(r));
  expect(followingRecurrence(r, 'T', 'A-1', '2026-12-08')).toMatchObject({
    index: 1,
    anchor: { on: '2026-12-08' },
  });
  expect(followingRecurrence(r, 'T', 'A-1').anchor).not.toHaveProperty('on');
});

it('says whether finishing brings a next one', () => {
  const r = repeat('2026-12-07');
  expect(stillRepeats(r)).toBe(true);
  expect(stillRepeats({ ...r, nextTaskId: 'T_r1' })).toBe(false);
  expect(stillRepeats({ ...r, lastOne: true })).toBe(false);
  expect(stillRepeats(null)).toBe(false);
});

describe('setting a repeat', () => {
  it('takes the due date off in the same write; the schedule keeps its day', () => {
    const friday = repeat('2027-01-01', { freq: 'weekly', byWeekday: ['fri'] });
    expect(setRepeat('a', friday, 0)).toEqual({
      recurrence: friday,
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
      updatedAt: 0,
      lastModifiedBy: 'a',
    });
    expect(friday.anchor).toMatchObject({ on: '2027-01-01', weekday: 'fri' });
  });
});
