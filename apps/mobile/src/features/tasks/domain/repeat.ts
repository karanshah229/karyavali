/**
 * T21 Repeat / T22 Custom repeat display and drafts (ux-spec 12A.14). Pure; unit-tested. The rules,
 * anchors and next dates come from `@karyavali/shared` recurrence.ts.
 */

import {
  buildRecurrence,
  dateOnlyInstantMs,
  dueParts,
  parseYmd,
  ordinal,
  presetRule,
  recurrenceSummary,
  RECURRENCE_LIMITS,
  stillRepeats,
  weekdayOf,
  weekOfMonth,
  WEEKDAYS,
  ymdKey,
  zonedYmd,
  type DueInfo,
  type Recurrence,
  type RecurrenceRule,
  type RepeatPreset,
  type Weekday,
} from '@karyavali/shared';

import { localDayKey, localNoonOfDay } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { fmt, getLocale, plural } from '@/i18n';
import { deviceFirstWeekday } from '@/lib/device-calendar';
import { deviceClock } from '@/lib/device-clock';

import { m3Strings as M } from '../m3-strings';
import { dayDiff, formatDateSpoken } from './dates';

/**
 * The task's repeat, or null when it doesn't repeat. A task whose next one exists, or that was the
 * last one, keeps its `recurrence` but doesn't repeat any more, also when it is reopened. KD-86: what
 * repeats has no due date.
 */
export function repeatOf(task: Pick<TaskDoc, 'kind' | 'recurrence'>): Recurrence | null {
  return task.kind !== 'mirror' && stillRepeats(task.recurrence) ? (task.recurrence ?? null) : null;
}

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

/**
 * The day a repeat counts from and its choices are named after ("Every week on Friday"): the due
 * date that goes away, else the day the repeat stands for, else today.
 */
export function repeatFrom(
  due: { ms: number; hasTime: boolean } | null,
  current: Recurrence | null,
  nowMs: number,
): DueInfo {
  if (due) return dueInfoFromLocal(due.ms, due.hasTime);
  const on = parseYmd(current?.anchor.on);
  if (on) return { dueAtMs: dateOnlyInstantMs(on), dueHasTime: false, dueDate: ymdKey(on) };
  return dueInfoFromLocal(nowMs, false);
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
  if (preset === 'daily') return M.repeat.daily;
  if (preset === 'weekdays') return M.repeat.weekdays;
  const rec = buildRecurrence({ rule: presetRule(preset, due, tz), due, seriesId: 'label' });
  return repeatSummary(rec);
}

/** "Every week on Friday" in the app language (`recurrenceSummary` words, packages/shared). */
export function repeatSummary(r: Parameters<typeof recurrenceSummary>[0]): string {
  return recurrenceSummary(r, getLocale());
}

const lowerFirst = (s: string) => (s ? s[0]?.toLowerCase() + s.slice(1) : s);

/** "Repeats every week on Friday" (T22 summary; spoken where a task has no due date). */
export function repeatsLine(r: Parameters<typeof recurrenceSummary>[0]): string {
  return fmt(M.repeat.repeatsLine, { rule: lowerFirst(repeatSummary(r)) });
}

/** Screen-reader word for the card/row repeat icon: "Repeats weekly". */
export function repeatIconLabel(r: Pick<Recurrence, 'freq'>): string {
  return fmt(M.repeat.spokenIcon, { freq: M.repeat.freqWords[r.freq] ?? '' });
}

/**
 * "Next one appears tomorrow", on a finished repeating task until the next one is there. Null while
 * the server has not planned it.
 */
export function nextAppears(
  task: Pick<TaskDoc, 'kind' | 'recurrence' | 'nextRepeatAt'>,
  nowMs: number,
): string | null {
  const rec = repeatOf(task);
  const at = millis(task.nextRepeatAt ?? null);
  if (!rec || at == null) return null;
  // The day in the repeat's zone, wherever this phone is.
  const day = localNoonOfDay(ymdKey(zonedYmd(at, rec.tz))) ?? at;
  const days = dayDiff(nowMs, day);
  if (days <= 0) return M.repeat.nextToday;
  if (days === 1) return M.repeat.nextTomorrow;
  return fmt(M.repeat.nextOn, { date: formatDateSpoken(day, nowMs) });
}

/**
 * A repeat to store, for a task without a due date (KD-86). Changing a repeat stays in its series. A
 * new one gets a series of its own: the task may have had a repeat before, and the tasks of a series
 * have fixed ids, so its next one could be there already.
 */
export function recurrenceFor(input: {
  rule: RecurrenceRule;
  due: DueInfo;
  taskId: string;
  current: Recurrence | null | undefined;
  nowMs: number;
}): Recurrence {
  const cur = input.current ?? null;
  return buildRecurrence({
    rule: input.rule,
    due: input.due,
    seriesId: cur?.seriesId ?? `${input.taskId}_${input.nowMs.toString(36)}`,
    index: cur?.index ?? 0,
    previousTaskId: cur?.previousTaskId ?? null,
    previousShortId: cur?.previousShortId ?? null,
    withoutDue: true,
  });
}

/** The same schedule with another "Count from", or only without the due date: its days stay as set. */
export function sameSchedule(
  current: Recurrence,
  due: DueInfo,
  basis: Recurrence['basis'] = current.basis,
): Recurrence {
  const on = ymdKey(dueParts(due, current.tz).date);
  return { ...current, basis, anchor: { ...current.anchor, on } };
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
  const [one, other] = M.repeat.units[unit];
  return plural(n, { one, other });
}

/** "On day 5" · "On the first Friday" ("last" when it is the 5th of its kind). */
export function monthOptionLabels(due: DueInfo, tz: string): { day: string; weekday: string } {
  const d = dueParts(due, tz).date;
  const week = weekOfMonth(d);
  const o = M.repeat.ordinals;
  const words: Record<string, string> = {
    '1': o.first,
    '2': o.second,
    '3': o.third,
    '4': o.fourth,
    '-1': o.last,
  };
  const dayName = dayLong(weekdayOf(d));
  return {
    day: fmt(M.repeat.onDay, { n: d.day }),
    weekday: fmt(M.repeat.onThe, { ordinal: words[String(week)] ?? o.first, weekday: dayName }),
  };
}

/** "Monday" in the app language (read at render time). */
export const dayLong = (d: Weekday): string => M.repeat.dayNames[d];

/** "Mon" in the app language (read at render time). */
export const dayShort = (d: Weekday): string => M.repeat.dayShort[d];

/** Weekdays in the locale's order (first day of week from the device; Monday by default). */
export function weekdayOrder(
  firstWeekday: number | null | undefined = deviceFirstWeekday(),
): Weekday[] {
  // expo-localization: 1 = Sunday … 7 = Saturday.
  const startIndex = firstWeekday === 1 ? 6 : firstWeekday === 7 ? 5 : 0;
  return [...WEEKDAYS.slice(startIndex), ...WEEKDAYS.slice(0, startIndex)];
}

/** Toggle a weekday chip; at least one stays selected. */
export function toggleWeekday(days: readonly Weekday[], day: Weekday): Weekday[] {
  if (days.includes(day)) return days.length > 1 ? days.filter((d) => d !== day) : [...days];
  return [...days, day];
}

export { ordinal };
