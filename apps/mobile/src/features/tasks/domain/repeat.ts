/**
 * T21 Repeat / T22 Custom repeat display and drafts (ux-spec 12A.14). Pure; unit-tested. The rules,
 * anchors and next dates come from `@karyavali/shared` recurrence.ts.
 */
import { getCalendars } from 'expo-localization';

import {
  buildRecurrence,
  dateOnlyInstantMs,
  dueParts,
  ordinal,
  presetRule,
  recurrenceSummary,
  RECURRENCE_LIMITS,
  weekdayOf,
  weekOfMonth,
  WEEKDAYS,
  type DueInfo,
  type Recurrence,
  type RecurrenceRule,
  type RepeatPreset,
  type Weekday,
} from '@karyavali/shared';

import { localDayKey } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';
import { deviceClock } from '@/lib/device-clock';

import { m3Strings as M } from '../m3-strings';

const R = M.repeat;

/** The zone a new repeat is counted in: this phone's (A68). */
export function repeatTimeZone(): string {
  return deviceClock().timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

/** A due date as the UI holds it (local ms; date-only = any time on the local day) → DueInfo. */
export function dueInfoFromLocal(valueMs: number, hasTime: boolean): DueInfo {
  if (hasTime) return { dueAtMs: valueMs, dueHasTime: true, dueDate: null };
  const day = localDayKey(valueMs);
  return { dueAtMs: dateOnlyInstantMs(day), dueHasTime: false, dueDate: day };
}

/** The stored due date of a task as DueInfo, or null. */
export function dueInfoOf(task: Pick<TaskDoc, 'dueAt' | 'dueHasTime' | 'dueDate'>): DueInfo | null {
  const ms = millis(task.dueAt ?? null);
  if (ms == null) return null;
  return { dueAtMs: ms, dueHasTime: task.dueHasTime === true, dueDate: task.dueDate ?? null };
}

type FixedPreset = Exclude<RepeatPreset, 'never' | 'custom'>;
export const FIXED_PRESETS: readonly FixedPreset[] = [
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
];

/** "Every day", "Every week on Friday", "Every month on the 5th", "Every year on 5 December". */
export function presetLabel(preset: FixedPreset, due: DueInfo, tz: string): string {
  if (preset === 'daily') return R.daily;
  if (preset === 'weekdays') return R.weekdays;
  const rec = buildRecurrence({ rule: presetRule(preset, due, tz), due, seriesId: 'label' });
  return recurrenceSummary(rec);
}

const lowerFirst = (s: string) => (s ? s[0]?.toLowerCase() + s.slice(1) : s);

/** "Repeats every week on Friday" (T3 line under Due date, T22 summary). */
export function repeatsLine(r: Parameters<typeof recurrenceSummary>[0]): string {
  return fmt(R.repeatsLine, { rule: lowerFirst(recurrenceSummary(r)) });
}

/** Screen-reader word for the card/row repeat icon: "Repeats weekly". */
export function repeatIconLabel(r: Pick<Recurrence, 'freq'>): string {
  return fmt(R.spokenIcon, { freq: R.freqWords[r.freq] ?? '' });
}

/**
 * A repeat to store, keeping the series bookkeeping of the current one (changing a repeat stays in
 * the same series; a new one starts with this task).
 */
export function recurrenceFor(input: {
  rule: RecurrenceRule;
  due: DueInfo;
  taskId: string;
  current: Recurrence | null | undefined;
}): Recurrence {
  const cur = input.current ?? null;
  return buildRecurrence({
    rule: input.rule,
    due: input.due,
    seriesId: cur?.seriesId ?? input.taskId,
    index: cur?.index ?? 0,
    previousTaskId: cur?.previousTaskId ?? null,
    previousShortId: cur?.previousShortId ?? null,
  });
}

// ---------------------------------------------------------------- T22 draft

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

export type CustomDraft = {
  interval: number;
  unit: RepeatUnit;
  byWeekday: Weekday[];
  monthMode: 'day' | 'weekday';
  ends: 'never' | 'on' | 'after';
  /** 'YYYY-MM-DD' for "On a date". */
  endsOn: string;
  endsCount: number;
};

const UNIT_OF: Record<RecurrenceRule['freq'], RepeatUnit> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
};
const FREQ_OF: Record<RepeatUnit, RecurrenceRule['freq']> = {
  day: 'daily',
  week: 'weekly',
  month: 'monthly',
  year: 'yearly',
};

/** T22 starting values: the current repeat, else every 1 week on the due date's weekday. */
export function draftFrom(
  current: Recurrence | null | undefined,
  due: DueInfo,
  tz: string,
  nowMs: number,
): CustomDraft {
  const weekday = weekdayOf(dueParts(due, tz).date);
  const monthLater = new Date(nowMs);
  monthLater.setMonth(monthLater.getMonth() + 1);
  const base: CustomDraft = {
    interval: 1,
    unit: 'week',
    byWeekday: [weekday],
    monthMode: 'day',
    ends: 'never',
    endsOn: localDayKey(monthLater.getTime()),
    endsCount: 5,
  };
  if (!current) return base;
  return {
    interval: current.interval,
    unit: UNIT_OF[current.freq],
    byWeekday: current.byWeekday.length ? [...current.byWeekday] : [weekday],
    monthMode: current.monthMode,
    ends: current.ends.type,
    endsOn: current.ends.on ?? base.endsOn,
    endsCount: current.ends.count ?? base.endsCount,
  };
}

/** The rule a T22 draft stands for. */
export function ruleFromDraft(
  draft: CustomDraft,
  basis: RecurrenceRule['basis'],
  tz: string,
): RecurrenceRule {
  const interval = clampInterval(draft.interval);
  return {
    freq: FREQ_OF[draft.unit],
    interval,
    byWeekday: draft.unit === 'week' ? [...draft.byWeekday] : [],
    monthMode: draft.unit === 'month' ? draft.monthMode : 'day',
    ends: {
      type: draft.ends,
      on: draft.ends === 'on' ? draft.endsOn : null,
      count: draft.ends === 'after' ? clampCount(draft.endsCount) : null,
    },
    basis,
    tz,
  };
}

export const clampInterval = (n: number) =>
  Math.max(1, Math.min(RECURRENCE_LIMITS.maxInterval, Math.round(n) || 1));
export const clampCount = (n: number) =>
  Math.max(1, Math.min(RECURRENCE_LIMITS.maxCount, Math.round(n) || 1));

/** T22 live summary: "Repeats every 2 weeks on Monday and Thursday". */
export function draftSummary(draft: CustomDraft, due: DueInfo, tz: string): string {
  const rec = buildRecurrence({ rule: ruleFromDraft(draft, 'due', tz), due, seriesId: 'draft' });
  return repeatsLine(rec);
}

/** "day" / "days" etc., following the number. */
export function unitWord(unit: RepeatUnit, n: number): string {
  const [one, many] = R.units[unit];
  return n === 1 ? one : many;
}

/** "On day 5" · "On the first Friday" ("last" when it is the 5th of its kind). */
export function monthOptionLabels(due: DueInfo, tz: string): { day: string; weekday: string } {
  const d = dueParts(due, tz).date;
  const week = weekOfMonth(d);
  const words: Record<string, string> = {
    '1': 'first',
    '2': 'second',
    '3': 'third',
    '4': 'fourth',
    '-1': 'last',
  };
  const dayName = DAY_LONG[weekdayOf(d)];
  return {
    day: fmt(R.onDay, { n: d.day }),
    weekday: fmt(R.onThe, { ordinal: words[String(week)] ?? 'first', weekday: dayName }),
  };
}

export const DAY_LONG: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const DAY_SHORT: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

/** Weekdays in the locale's order (first day of week from the device; Monday by default). */
export function weekdayOrder(
  firstWeekday: number | null | undefined = localeFirstWeekday(),
): Weekday[] {
  // expo-localization: 1 = Sunday … 7 = Saturday.
  const startIndex = firstWeekday === 1 ? 6 : firstWeekday === 7 ? 5 : 0;
  return [...WEEKDAYS.slice(startIndex), ...WEEKDAYS.slice(0, startIndex)];
}

function localeFirstWeekday(): number | null {
  try {
    return getCalendars()[0]?.firstWeekday ?? null;
  } catch {
    return null;
  }
}

/** Toggle a weekday chip; at least one stays selected. */
export function toggleWeekday(days: readonly Weekday[], day: Weekday): Weekday[] {
  if (days.includes(day)) return days.length > 1 ? days.filter((d) => d !== day) : [...days];
  return [...days, day];
}

export { ordinal };
