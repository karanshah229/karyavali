import { buildRecurrence, presetRule, type DueInfo, type Recurrence } from '@karyavali/shared';

import {
  clampInterval,
  draftFrom,
  draftSummary,
  dueInfoFromLocal,
  monthOptionLabels,
  nextAppears,
  presetLabel,
  recurrenceFor,
  repeatFrom,
  repeatIconLabel,
  repeatOf,
  repeatsLine,
  ruleFromDraft,
  toggleWeekday,
  weekdayOrder,
} from './repeat';
import { makeTask, ts } from '../__fixtures__/tasks';

const TZ = 'Asia/Kolkata';
const day = (key: string): DueInfo => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return { dueAtMs: Date.UTC(y, m - 1, d, 12), dueHasTime: false, dueDate: key };
};
const NOW = Date.UTC(2026, 11, 5, 6);

describe('T21 labels from the due date', () => {
  const sat = day('2026-12-05'); // a Saturday
  it('builds preset labels', () => {
    expect(presetLabel('daily', sat, TZ)).toBe('Every day');
    expect(presetLabel('weekdays', sat, TZ)).toBe('Every weekday');
    expect(presetLabel('weekly', sat, TZ)).toBe('Every week on Saturday');
    expect(presetLabel('monthly', sat, TZ)).toBe('Every month on the 5th');
    expect(presetLabel('yearly', sat, TZ)).toBe('Every year on 5 December');
    expect(presetLabel('monthly', day('2027-01-31'), TZ)).toBe('Every month on the 31st');
    expect(presetLabel('yearly', day('2028-02-29'), TZ)).toBe('Every year on 29 February');
  });

  it('writes the T3 line and the spoken icon', () => {
    const rec = buildRecurrence({ rule: presetRule('weekly', sat, TZ), due: sat, seriesId: 't1' });
    expect(repeatsLine(rec)).toBe('Repeats every week on Saturday');
    expect(repeatIconLabel(rec)).toBe('Repeats weekly');
  });

  it('turns a date picked in the UI into a floating due date', () => {
    const local = new Date(2026, 11, 5, 12).getTime();
    expect(dueInfoFromLocal(local, false)).toEqual(day('2026-12-05'));
    expect(dueInfoFromLocal(local, true)).toEqual({
      dueAtMs: local,
      dueHasTime: true,
      dueDate: null,
    });
  });

  it('keeps the series when the repeat changes, starts one when new', () => {
    const due = day('2026-12-05');
    const first = recurrenceFor({
      rule: presetRule('daily', due, TZ),
      due,
      taskId: 'task9',
      current: null,
      nowMs: NOW,
    });
    // A series of its own: `task9_r1` may be there from a repeat this task had before.
    expect(first).toMatchObject({
      seriesId: `task9_${NOW.toString(36)}`,
      index: 0,
      previousTaskId: null,
      anchor: { on: '2026-12-05' },
    });
    const changed = recurrenceFor({
      rule: presetRule('weekly', due, TZ),
      due,
      taskId: 'task9_r3',
      current: {
        ...first,
        seriesId: 'task9',
        index: 3,
        previousTaskId: 'task9_r2',
        previousShortId: 'HOME-4',
      },
      nowMs: NOW,
    });
    expect(changed).toMatchObject({
      freq: 'weekly',
      seriesId: 'task9',
      index: 3,
      previousTaskId: 'task9_r2',
      previousShortId: 'HOME-4',
    });
  });
});

describe('a repeating task without a due date (KD-86)', () => {
  const weekly = (over: Partial<Recurrence> = {}): Recurrence => ({
    ...buildRecurrence({
      rule: presetRule('weekly', day('2026-12-04'), TZ),
      due: day('2026-12-04'),
      seriesId: 't1',
      withoutDue: true,
    }),
    ...over,
  });

  it('repeats only while a next one is to come', () => {
    const rec = weekly();
    expect(repeatOf(makeTask({ recurrence: rec }))).toBe(rec);
    expect(repeatOf(makeTask({ recurrence: null }))).toBeNull();
    expect(repeatOf(makeTask({ recurrence: weekly({ nextTaskId: 't1_r1' }) }))).toBeNull();
    expect(repeatOf(makeTask({ recurrence: weekly({ lastOne: true }) }))).toBeNull();
    expect(repeatOf(makeTask({ recurrence: rec, kind: 'mirror' }))).toBeNull();
  });

  it('counts from the due date, else from its own day, else from today', () => {
    const now = new Date(2026, 11, 5, 9).getTime();
    const due = { ms: new Date(2026, 11, 9, 12).getTime(), hasTime: false };
    expect(repeatFrom(due, weekly(), now)).toEqual(day('2026-12-09'));
    expect(repeatFrom(null, weekly(), now)).toEqual(day('2026-12-04'));
    expect(repeatFrom(null, null, now)).toEqual(day('2026-12-05'));
    // Written before the day was stored.
    const old = weekly();
    delete (old.anchor as { on?: string }).on;
    expect(repeatFrom(null, old, now)).toEqual(day('2026-12-05'));
  });

  it('says when the next one appears', () => {
    const now = new Date(2026, 11, 5, 9).getTime();
    const at = (y: number, m: number, d: number) => ts(Date.UTC(y, m, d) - 5.5 * 3_600_000);
    const says = (nextRepeatAt: unknown, rec = weekly()) =>
      nextAppears(makeTask({ recurrence: rec, nextRepeatAt } as never), now);
    expect(says(at(2026, 11, 5))).toBe('Next one appears today');
    expect(says(at(2026, 11, 4))).toBe('Next one appears today');
    expect(says(at(2026, 11, 6))).toBe('Next one appears tomorrow');
    expect(says(at(2026, 11, 11))).toBe('Next one appears on Friday');
    expect(says(null)).toBeNull();
    expect(says(at(2026, 11, 6), weekly({ nextTaskId: 't1_r1' }))).toBeNull();
  });
});

describe('T22 custom repeat', () => {
  const due = day('2026-12-07'); // Monday

  it('starts from the due date weekday, every 1 week', () => {
    const d = draftFrom(null, due, TZ, NOW);
    expect(d).toMatchObject({ interval: 1, unit: 'week', byWeekday: ['mon'], ends: 'never' });
  });

  it('summarises live and builds the rule', () => {
    const d = {
      ...draftFrom(null, due, TZ, NOW),
      interval: 2,
      byWeekday: ['mon' as const, 'thu' as const],
    };
    expect(draftSummary(d, due, TZ)).toBe('Repeats every 2 weeks on Monday and Thursday');
    expect(ruleFromDraft({ ...d, ends: 'after', endsCount: 4 }, 'completion', TZ)).toEqual({
      freq: 'weekly',
      interval: 2,
      byWeekday: ['mon', 'thu'],
      monthMode: 'day',
      ends: { type: 'after', on: null, count: 4 },
      basis: 'completion',
      tz: TZ,
    });
    const monthly = { ...d, unit: 'month' as const, interval: 1, monthMode: 'weekday' as const };
    expect(draftSummary(monthly, due, TZ)).toBe('Repeats every month on the first Monday');
    expect(ruleFromDraft(monthly, 'due', TZ).byWeekday).toEqual([]);
  });

  it('reloads a stored repeat', () => {
    const rec = buildRecurrence({
      rule: {
        ...ruleFromDraft(draftFrom(null, due, TZ, NOW), 'due', TZ),
        interval: 3,
        ends: { type: 'on', on: '2027-03-01', count: null },
      },
      due,
      seriesId: 's',
    });
    expect(draftFrom(rec, due, TZ, NOW)).toMatchObject({
      interval: 3,
      unit: 'week',
      ends: 'on',
      endsOn: '2027-03-01',
    });
  });

  it('labels the month options ("last" for the 5th of its kind)', () => {
    expect(monthOptionLabels(day('2026-12-05'), TZ)).toEqual({
      day: 'On day 5',
      weekday: 'On the first Saturday',
    });
    expect(monthOptionLabels(day('2026-12-29'), TZ).weekday).toBe('On the last Tuesday');
  });

  it('orders weekdays by the locale and keeps one selected', () => {
    expect(weekdayOrder(2)[0]).toBe('mon');
    expect(weekdayOrder(1)[0]).toBe('sun');
    expect(weekdayOrder(7)[0]).toBe('sat');
    expect(toggleWeekday(['mon'], 'mon')).toEqual(['mon']);
    expect(toggleWeekday(['mon'], 'sat')).toEqual(['mon', 'sat']);
    expect(toggleWeekday(['mon', 'sat'], 'mon')).toEqual(['sat']);
    expect(clampInterval(0)).toBe(1);
    expect(clampInterval(150)).toBe(99);
  });
});
