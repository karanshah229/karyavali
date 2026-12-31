/**
 * Repeating tasks (M3: E6; ux-spec 12A.14 T21/T22, E53, A63, A68).
 *
 * The app sets a repeat with `setRepeat(actorId, buildRecurrence({...}))`
 * (rules validate the shape) and stops it with `stopRepeat`.
 *
 * KD-86: a repeating task has no due date. `anchor.on` is the schedule day it
 * stands for, and its next one is made on its own day (`nextRepeatDay`,
 * `nextRepeatAt`), not at once. Until the dates of the current repeating tasks
 * are removed (functions/src/tasks/repeat-dates.ts) those that still have one
 * go on as before, which is the rest of this comment. Apps up to 0.7.0 set the
 * due date to today with a repeat, and stop the repeat with "No date".
 *
 * When a repeating task with a due date enters a Done status, onTaskWrite creates the next
 * task once (`recurrenceNextTaskId`, so retries and re-completion never make
 * a second one) with `planNextRepeat`'s dates, copying title, notes, priority,
 * tags, assignees, completion mode, checklist (unchecked), the repeat, and the
 * task's open subtasks (unchecked; decisions-log 2026-12-05 overrides A63).
 * Relations, comments, attachments and time are not copied. Assignees are not
 * notified. Up-to-date Linked tasks follow the new task.
 *
 * Date rules: dates are counted in `tz` (the zone saved with the repeat). A
 * day a month doesn't have uses its last day and the next month returns to
 * the anchor ("the 31st" → 30 Apr → 31 May; 29 Feb → 28 Feb). A timed task
 * keeps its wall-clock time across daylight saving. "After n times" counts
 * this task as the first. Due-date basis skips missed dates to today or later;
 * completion basis counts from the completion day. A start date moves by the
 * same number of days.
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import type { Locale } from './locale';
import {
  addDays,
  addMonthsClamped,
  compareYmd,
  dateOnlyInstantMs,
  daysBetween,
  dueDateOf,
  nthWeekdayOfMonth,
  parseHm,
  parseYmd,
  startDateOf,
  weekdayIndex,
  weekdayOf,
  weekOfMonth,
  weekStart,
  ymdKey,
  zonedDayStart,
  zonedHm,
  zonedInstant,
  zonedYmd,
  type Ymd,
} from './dates';
import { isValidTimeZone } from './notifications';
import type { PersonId, Recurrence, RecurrenceRule, TaskId, Weekday } from './types';
import { RECURRENCE_FREQS, WEEKDAYS } from './types';
import { ContractError } from './validation';

export const RECURRENCE_LIMITS = { maxInterval: 99, maxCount: 999 } as const;

/** T21 options. */
export const REPEAT_PRESETS = [
  'never',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
  'custom',
] as const;
export type RepeatPreset = (typeof REPEAT_PRESETS)[number];

const WORKWEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** A due date as stored on a task. */
export interface DueInfo {
  dueAtMs: number;
  dueHasTime: boolean;
  /** Floating day for date-only dues (E60); derived from dueAtMs when missing. */
  dueDate?: string | null;
}

/** Calendar day (and wall time for timed dues) of a due date in a zone. */
export function dueParts(due: DueInfo, tz: string): { date: Ymd; time: string | null } {
  if (due.dueHasTime) return { date: zonedYmd(due.dueAtMs, tz), time: zonedHm(due.dueAtMs, tz) };
  const key = dueDateOf({ dueAt: due.dueAtMs, dueHasTime: false, dueDate: due.dueDate ?? null });
  return { date: parseYmd(key) as Ymd, time: null };
}

/** The rule behind a T21 option, labelled from the due date. */
export function presetRule(
  preset: Exclude<RepeatPreset, 'never' | 'custom'>,
  due: DueInfo,
  tz: string,
  basis: RecurrenceRule['basis'] = 'due',
): RecurrenceRule {
  const { date } = dueParts(due, tz);
  const base = {
    interval: 1,
    byWeekday: [] as Weekday[],
    monthMode: 'day' as const,
    ends: { type: 'never' as const, on: null, count: null },
    basis,
    tz,
  };
  switch (preset) {
    case 'daily':
      return { ...base, freq: 'daily' };
    case 'weekdays':
      return { ...base, freq: 'weekly', byWeekday: [...WORKWEEK] };
    case 'weekly':
      return { ...base, freq: 'weekly', byWeekday: [weekdayOf(date)] };
    case 'monthly':
      return { ...base, freq: 'monthly' };
    case 'yearly':
      return { ...base, freq: 'yearly' };
  }
}

/** The T21 option a repeat shows as checked. */
export function presetOf(
  rule: RecurrenceRule | null | undefined,
  due: DueInfo | null,
): RepeatPreset {
  if (!rule) return 'never';
  const plain = rule.interval === 1 && rule.ends.type === 'never';
  if (!plain) return 'custom';
  const days = [...rule.byWeekday].sort();
  if (rule.freq === 'daily') return 'daily';
  if (rule.freq === 'weekly' && days.join() === [...WORKWEEK].sort().join()) return 'weekdays';
  if (rule.freq === 'weekly' && days.length === 1 && due) {
    return days[0] === weekdayOf(dueParts(due, rule.tz).date) ? 'weekly' : 'custom';
  }
  if (rule.freq === 'monthly' && rule.monthMode === 'day') return 'monthly';
  if (rule.freq === 'yearly') return 'yearly';
  return 'custom';
}

function validateRule(rule: RecurrenceRule): void {
  if (!(RECURRENCE_FREQS as readonly string[]).includes(rule.freq))
    throw new ContractError('invalid', 'recurrence.freq');
  if (
    !Number.isInteger(rule.interval) ||
    rule.interval < 1 ||
    rule.interval > RECURRENCE_LIMITS.maxInterval
  )
    throw new ContractError('invalid', 'recurrence.interval');
  const days = rule.byWeekday ?? [];
  if (
    !days.every((d) => (WEEKDAYS as readonly string[]).includes(d)) ||
    new Set(days).size !== days.length
  )
    throw new ContractError('invalid', 'recurrence.byWeekday');
  if (rule.freq === 'weekly' && days.length === 0)
    throw new ContractError('required', 'recurrence.byWeekday');
  if (rule.monthMode !== 'day' && rule.monthMode !== 'weekday')
    throw new ContractError('invalid', 'recurrence.monthMode');
  if (rule.basis !== 'due' && rule.basis !== 'completion')
    throw new ContractError('invalid', 'recurrence.basis');
  if (!isValidTimeZone(rule.tz)) throw new ContractError('invalid', 'recurrence.tz');
  const e = rule.ends;
  if (e.type === 'on' && !parseYmd(e.on)) throw new ContractError('invalid', 'recurrence.ends');
  if (
    e.type === 'after' &&
    (!Number.isInteger(e.count) ||
      (e.count ?? 0) < 1 ||
      (e.count ?? 0) > RECURRENCE_LIMITS.maxCount)
  )
    throw new ContractError('invalid', 'recurrence.ends');
  if (!['never', 'on', 'after'].includes(e.type))
    throw new ContractError('invalid', 'recurrence.ends');
}

/**
 * A repeat to store on a task, with anchors taken from its due date.
 * `seriesId` is the task's own id for a new repeat. KD-86, without a due date: `due` is the day the
 * schedule counts from (the due date being taken off, else today) and `withoutDue` stores that day.
 */
export function buildRecurrence(input: {
  rule: RecurrenceRule;
  due: DueInfo;
  seriesId: TaskId;
  index?: number;
  previousTaskId?: TaskId | null;
  previousShortId?: string | null;
  withoutDue?: boolean;
}): Recurrence {
  validateRule(input.rule);
  if (!input.seriesId) throw new ContractError('required', 'recurrence.seriesId');
  const { date, time } = dueParts(input.due, input.rule.tz);
  const weekly = input.rule.freq === 'weekly';
  return {
    freq: input.rule.freq,
    interval: input.rule.interval,
    byWeekday: weekly
      ? [...input.rule.byWeekday].sort((a, b) => weekdayIndex(a) - weekdayIndex(b))
      : [],
    monthMode: input.rule.monthMode,
    ends: {
      type: input.rule.ends.type,
      on: input.rule.ends.type === 'on' ? input.rule.ends.on : null,
      count: input.rule.ends.type === 'after' ? input.rule.ends.count : null,
    },
    basis: input.rule.basis,
    tz: input.rule.tz,
    anchor: {
      day: date.day,
      month: date.month,
      week: weekOfMonth(date),
      weekday: weekdayOf(date),
      time,
      ...(input.withoutDue ? { on: ymdKey(date) } : {}),
    },
    seriesId: input.seriesId,
    index: input.index ?? 0,
    nextTaskId: null,
    lastOne: false,
    previousTaskId: input.previousTaskId ?? null,
    previousShortId: input.previousShortId ?? null,
  };
}

/**
 * Set or change the repeat (T21/T22 "Done"). KD-86: a repeating task has no due date, so the same
 * write takes it off; build `recurrence` with `withoutDue`, which keeps its day.
 */
export function setRepeat<TS = ServerTimeMarker>(
  actorId: PersonId,
  recurrence: Recurrence,
  now?: TS,
): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), {
    recurrence,
    dueAt: null,
    dueHasTime: false,
    dueDate: null,
  });
}

/** T21 "Never". */
export function stopRepeat<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), { recurrence: null });
}

/** Fields that define the schedule (bookkeeping such as nextTaskId is excluded). */
const RULE_KEYS = ['freq', 'interval', 'byWeekday', 'monthMode', 'ends', 'basis', 'tz', 'anchor'];

/**
 * The schedule part of a stored repeat, for comparing two versions. Without `anchor.on`, which moves
 * by itself: nobody changed the repeat.
 */
export function recurrenceRuleOf(r: unknown): Record<string, unknown> | null {
  if (!r || typeof r !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const k of RULE_KEYS) out[k] = (r as Record<string, unknown>)[k] ?? null;
  if (out.anchor && typeof out.anchor === 'object') {
    const anchor = { ...(out.anchor as Record<string, unknown>) };
    delete anchor.on;
    out.anchor = anchor;
  }
  return out;
}

/** Will finishing this task make a next one? Not when that was made already, or it was the last. */
export function stillRepeats(r: Partial<Recurrence> | null | undefined): boolean {
  return !!r && typeof r === 'object' && !!r.seriesId && !r.nextTaskId && r.lastOne !== true;
}

// ---------------------------------------------------------------- schedule

type Schedule = Pick<Recurrence, 'freq' | 'interval' | 'byWeekday' | 'monthMode' | 'anchor'>;

const MAX_STEPS = 20_000;

/** Schedule dates strictly after `from`, aligned to `from` (the old due day). */
function* occurrencesAfter(s: Schedule, from: Ymd): Generator<Ymd> {
  const n = s.interval;
  switch (s.freq) {
    case 'daily':
      for (let k = 1; k < MAX_STEPS; k++) yield addDays(from, k * n);
      return;
    case 'weekly': {
      const days = (s.byWeekday.length ? s.byWeekday : [weekdayOf(from)])
        .map(weekdayIndex)
        .sort((a, b) => a - b);
      const w0 = weekStart(from);
      for (let w = 0; w < MAX_STEPS; w += n)
        for (const d of days) {
          const date = addDays(w0, w * 7 + d);
          if (compareYmd(date, from) > 0) yield date;
        }
      return;
    }
    case 'monthly':
      for (let k = 1; k < MAX_STEPS; k++) {
        const m = addMonthsClamped(from.year, from.month, k * n, 1);
        if (s.monthMode === 'weekday') {
          const d = nthWeekdayOfMonth(
            m.year,
            m.month,
            s.anchor.weekday ?? weekdayOf(from),
            s.anchor.week ?? weekOfMonth(from),
          );
          if (d) yield d;
        } else yield addMonthsClamped(from.year, from.month, k * n, s.anchor.day ?? from.day);
      }
      return;
    case 'yearly':
      for (let k = 1; k < MAX_STEPS; k++) {
        const y = from.year + k * n;
        yield addMonthsClamped(y, s.anchor.month ?? from.month, 0, s.anchor.day ?? from.day);
      }
      return;
  }
}

/** The first schedule date counted from the completion day (completion basis). */
function fromCompletion(s: Schedule, comp: Ymd): Ymd {
  const n = s.interval;
  switch (s.freq) {
    case 'daily':
      return addDays(comp, n);
    case 'weekly': {
      const start = addDays(comp, 7 * (n - 1));
      const gen = occurrencesAfter({ ...s, interval: 1 }, start);
      return gen.next().value as Ymd;
    }
    case 'monthly': {
      if (s.monthMode === 'weekday') {
        for (let k = n; k < n + 24; k++) {
          const m = addMonthsClamped(comp.year, comp.month, k, 1);
          const d = nthWeekdayOfMonth(
            m.year,
            m.month,
            s.anchor.weekday ?? weekdayOf(comp),
            s.anchor.week ?? 1,
          );
          if (d) return d;
        }
        return addMonthsClamped(comp.year, comp.month, n, comp.day);
      }
      return addMonthsClamped(comp.year, comp.month, n, s.anchor.day ?? comp.day);
    }
    case 'yearly':
      return addMonthsClamped(
        comp.year + n,
        s.anchor.month ?? comp.month,
        0,
        s.anchor.day ?? comp.day,
      );
  }
}

/**
 * The next due day of a repeating task, or null when the series ends here
 * ("This was the last one").
 */
export function nextOccurrence(
  rec: Recurrence,
  input: { due: DueInfo; completedAtMs: number; nowMs: number },
): Ymd | null {
  if (endsByCount(rec)) return null;
  const tz = rec.tz;
  let next: Ymd | null = null;
  if (rec.basis === 'completion') {
    next = fromCompletion(rec, zonedYmd(input.completedAtMs, tz));
  } else {
    const from = dueParts(input.due, tz).date;
    const today = zonedYmd(input.nowMs, tz);
    for (const d of occurrencesAfter(rec, from)) {
      if (compareYmd(d, today) >= 0) {
        next = d;
        break;
      }
    }
  }
  return next && !endsBefore(rec, next) ? next : null;
}

const endsByCount = (rec: Recurrence): boolean =>
  rec.ends.type === 'after' && rec.index + 1 >= (rec.ends.count ?? 1);

function endsBefore(rec: Recurrence, day: Ymd): boolean {
  const end = rec.ends.type === 'on' ? parseYmd(rec.ends.on) : null;
  return !!end && compareYmd(day, end) > 0;
}

/**
 * KD-86: the day the next one of a repeat without a due date appears, or null when the series ends
 * here. Fixed schedule: the first schedule day after both the day this task stands for (`anchor.on`)
 * and the day it was finished, so finishing early or late never brings the same day back.
 * "Completion date": counted from the day it was finished.
 */
export function nextRepeatDay(rec: Recurrence, finishedAtMs: number): Ymd | null {
  if (endsByCount(rec)) return null;
  const finished = zonedYmd(finishedAtMs, rec.tz);
  let next: Ymd | null = null;
  if (rec.basis === 'completion') next = fromCompletion(rec, finished);
  else
    for (const d of occurrencesAfter(rec, parseYmd(rec.anchor.on) ?? finished))
      if (compareYmd(d, finished) > 0) {
        next = d;
        break;
      }
  return next && !endsBefore(rec, next) ? next : null;
}

/** When a repeat day starts in the repeat's zone. Where clocks skip midnight, the first hour there is. */
export function repeatDayStart(day: Ymd, tz: string): number {
  let ms = zonedDayStart(day, tz);
  while (compareYmd(zonedYmd(ms, tz), day) < 0) ms += 15 * 60_000;
  return ms;
}

/** KD-86: the start date of a next one without a due date: it moves by as many days as the schedule. */
export function nextRepeatStart(
  rec: Recurrence,
  task: Pick<RepeatTaskDates, 'startAtMs' | 'startHasTime' | 'startDate'>,
  day: Ymd,
): MovedStart {
  const from = parseYmd(rec.anchor.on);
  return movedStart(task, from ? daysBetween(from, day) : 0, rec.tz);
}

export interface RepeatTaskDates {
  dueAtMs: number;
  dueHasTime: boolean;
  dueDate?: string | null;
  startAtMs?: number | null;
  startHasTime?: boolean;
  startDate?: string | null;
}

export type NextRepeatPlan =
  | { last: true }
  | {
      last: false;
      dueAtMs: number;
      dueHasTime: boolean;
      dueDate: string | null;
      startAtMs: number | null;
      startHasTime: boolean;
      startDate: string | null;
    };

/** Dates of the next task (or the end of the series). */
export function planNextRepeat(
  rec: Recurrence,
  task: RepeatTaskDates,
  completedAtMs: number,
  nowMs: number,
): NextRepeatPlan {
  const due: DueInfo = {
    dueAtMs: task.dueAtMs,
    dueHasTime: task.dueHasTime,
    dueDate: task.dueDate ?? null,
  };
  const date = nextOccurrence(rec, { due, completedAtMs, nowMs });
  if (!date) return { last: true };
  const tz = rec.tz;
  const old = dueParts(due, tz);
  const shift = daysBetween(old.date, date);
  let dueAtMs: number;
  let dueDate: string | null = null;
  if (task.dueHasTime) {
    const time = parseHm(rec.anchor.time) ? (rec.anchor.time as string) : (old.time ?? '09:00');
    dueAtMs = zonedInstant(date, time, tz);
  } else {
    dueDate = ymdKey(date);
    dueAtMs = dateOnlyInstantMs(date);
  }
  return {
    last: false,
    dueAtMs,
    dueHasTime: task.dueHasTime,
    dueDate,
    ...movedStart(task, shift, tz),
  };
}

export interface MovedStart {
  startAtMs: number | null;
  startHasTime: boolean;
  startDate: string | null;
}

/** A start date moved by a number of days; a timed one keeps its wall-clock time. */
function movedStart(
  task: Pick<RepeatTaskDates, 'startAtMs' | 'startHasTime' | 'startDate'>,
  shift: number,
  tz: string,
): MovedStart {
  if (typeof task.startAtMs !== 'number')
    return { startAtMs: null, startHasTime: false, startDate: null };
  if (task.startHasTime === true) {
    const d = addDays(zonedYmd(task.startAtMs, tz), shift);
    const startAtMs = zonedInstant(d, zonedHm(task.startAtMs, tz), tz);
    return { startAtMs, startHasTime: true, startDate: null };
  }
  const key = startDateOf({
    startAt: task.startAtMs,
    startHasTime: false,
    startDate: task.startDate ?? null,
  });
  const d = addDays(parseYmd(key) as Ymd, shift);
  return { startAtMs: dateOnlyInstantMs(d), startHasTime: false, startDate: ymdKey(d) };
}

/** Deterministic id of the next task in a series (idempotent creation). */
export function recurrenceNextTaskId(rec: Pick<Recurrence, 'seriesId' | 'index'>): TaskId {
  return `${rec.seriesId}_r${rec.index + 1}`;
}

/** The repeat stored on the next task. `on` (KD-86): its schedule day, when it has no due date. */
export function followingRecurrence(
  rec: Recurrence,
  previousTaskId: TaskId,
  previousShortId: string | null,
  on: string | null = null,
): Recurrence {
  const anchor = { ...rec.anchor };
  delete anchor.on;
  if (on) anchor.on = on;
  return {
    ...rec,
    ends: { ...rec.ends },
    anchor,
    byWeekday: [...rec.byWeekday],
    index: rec.index + 1,
    nextTaskId: null,
    lastOne: false,
    previousTaskId,
    previousShortId,
  };
}

// ---------------------------------------------------------------- words

/** Words for `recurrenceSummary` in one language (D16). `{n}`, `{every}`, `{days}`... are filled in. */
export type RecurrenceWords = {
  /** Interval 1 / more: "Every week" / "Every {n} weeks". */
  every: Record<Recurrence['freq'], { one: string; other: string }>;
  /** Weekly, Monday to Friday. */
  weekday: string;
  /** "{every} on {days}". */
  onDays: string;
  /** "{every} on the {day}" ({day} = `dayOfMonth`). */
  onMonthDay: string;
  /** "{every} on the {week} {weekday}". */
  onMonthWeekday: string;
  /** "{every} on {day} {month}". */
  onYearDay: string;
  /** Monthly day: 1 → "1st" / "1er" / "1." / "1". */
  dayOfMonth: (n: number) => string;
  /** Day in a date ("5 December"): 1 → "1" / "1er" / "1.". */
  dayInDate: (n: number) => string;
  /** Week of the month: first … fourth, last (-1). */
  week: Record<'1' | '2' | '3' | '4' | '-1', string>;
  dayNames: Record<Weekday, string>;
  monthNames: readonly string[];
  listSep: string;
  listAnd: string;
};

/** 1st, 2nd, 3rd, 4th, 11th, 21st... */
export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  const suffix = n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

export const RECURRENCE_WORDS: Record<Locale, RecurrenceWords> = {
  en: {
    every: {
      daily: { one: 'Every day', other: 'Every {n} days' },
      weekly: { one: 'Every week', other: 'Every {n} weeks' },
      monthly: { one: 'Every month', other: 'Every {n} months' },
      yearly: { one: 'Every year', other: 'Every {n} years' },
    },
    weekday: 'Every weekday',
    onDays: '{every} on {days}',
    onMonthDay: '{every} on the {day}',
    onMonthWeekday: '{every} on the {week} {weekday}',
    onYearDay: '{every} on {day} {month}',
    dayOfMonth: ordinal,
    dayInDate: (n) => String(n),
    week: { '1': 'first', '2': 'second', '3': 'third', '4': 'fourth', '-1': 'last' },
    dayNames: {
      mon: 'Monday',
      tue: 'Tuesday',
      wed: 'Wednesday',
      thu: 'Thursday',
      fri: 'Friday',
      sat: 'Saturday',
      sun: 'Sunday',
    },
    monthNames: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    listSep: ', ',
    listAnd: ' and ',
  },
  hi: {
    every: {
      daily: { one: 'हर दिन', other: 'हर {n} दिन' },
      weekly: { one: 'हर हफ़्ते', other: 'हर {n} हफ़्ते' },
      monthly: { one: 'हर महीने', other: 'हर {n} महीने' },
      yearly: { one: 'हर साल', other: 'हर {n} साल' },
    },
    weekday: 'हर कार्यदिवस',
    onDays: '{every} {days} को',
    onMonthDay: '{every} {day} तारीख को',
    onMonthWeekday: '{every} {week} {weekday} को',
    onYearDay: '{every} {day} {month} को',
    dayOfMonth: (n) => String(n),
    dayInDate: (n) => String(n),
    week: { '1': 'पहले', '2': 'दूसरे', '3': 'तीसरे', '4': 'चौथे', '-1': 'आख़िरी' },
    dayNames: {
      mon: 'सोमवार',
      tue: 'मंगलवार',
      wed: 'बुधवार',
      thu: 'गुरुवार',
      fri: 'शुक्रवार',
      sat: 'शनिवार',
      sun: 'रविवार',
    },
    monthNames: [
      'जनवरी',
      'फ़रवरी',
      'मार्च',
      'अप्रैल',
      'मई',
      'जून',
      'जुलाई',
      'अगस्त',
      'सितंबर',
      'अक्टूबर',
      'नवंबर',
      'दिसंबर',
    ],
    listSep: ', ',
    listAnd: ' और ',
  },
  fr: {
    every: {
      daily: { one: 'Tous les jours', other: 'Tous les {n} jours' },
      weekly: { one: 'Toutes les semaines', other: 'Toutes les {n} semaines' },
      monthly: { one: 'Tous les mois', other: 'Tous les {n} mois' },
      yearly: { one: 'Tous les ans', other: 'Tous les {n} ans' },
    },
    weekday: 'Tous les jours ouvrés',
    onDays: '{every} le {days}',
    onMonthDay: '{every} le {day}',
    onMonthWeekday: '{every} le {week} {weekday}',
    onYearDay: '{every} le {day} {month}',
    dayOfMonth: (n) => (n === 1 ? '1er' : String(n)),
    dayInDate: (n) => (n === 1 ? '1er' : String(n)),
    week: { '1': 'premier', '2': 'deuxième', '3': 'troisième', '4': 'quatrième', '-1': 'dernier' },
    dayNames: {
      mon: 'lundi',
      tue: 'mardi',
      wed: 'mercredi',
      thu: 'jeudi',
      fri: 'vendredi',
      sat: 'samedi',
      sun: 'dimanche',
    },
    monthNames: [
      'janvier',
      'février',
      'mars',
      'avril',
      'mai',
      'juin',
      'juillet',
      'août',
      'septembre',
      'octobre',
      'novembre',
      'décembre',
    ],
    listSep: ', ',
    listAnd: ' et ',
  },
  de: {
    every: {
      daily: { one: 'Jeden Tag', other: 'Alle {n} Tage' },
      weekly: { one: 'Jede Woche', other: 'Alle {n} Wochen' },
      monthly: { one: 'Jeden Monat', other: 'Alle {n} Monate' },
      yearly: { one: 'Jedes Jahr', other: 'Alle {n} Jahre' },
    },
    weekday: 'Jeden Werktag',
    onDays: '{every} am {days}',
    onMonthDay: '{every} am {day}',
    onMonthWeekday: '{every} am {week} {weekday}',
    onYearDay: '{every} am {day} {month}',
    dayOfMonth: (n) => `${n}.`,
    dayInDate: (n) => `${n}.`,
    week: { '1': 'ersten', '2': 'zweiten', '3': 'dritten', '4': 'vierten', '-1': 'letzten' },
    dayNames: {
      mon: 'Montag',
      tue: 'Dienstag',
      wed: 'Mittwoch',
      thu: 'Donnerstag',
      fri: 'Freitag',
      sat: 'Samstag',
      sun: 'Sonntag',
    },
    monthNames: [
      'Januar',
      'Februar',
      'März',
      'April',
      'Mai',
      'Juni',
      'Juli',
      'August',
      'September',
      'Oktober',
      'November',
      'Dezember',
    ],
    listSep: ', ',
    listAnd: ' und ',
  },
};

/**
 * Summary of a repeat in the given language (English by default): "Every week on Friday",
 * "Every 2 weeks on Monday and Thursday", "Every month on the 5th", "Every month on the first
 * Friday", "Every year on 5 December", "Every weekday". T22 shows "Repeats " + lower-cased first
 * letter; History uses it as {rule}. Pass a locale or a words table.
 */
export function recurrenceSummary(
  r: Pick<Recurrence, 'freq' | 'interval' | 'byWeekday' | 'monthMode' | 'anchor'>,
  language: Locale | RecurrenceWords = 'en',
): string {
  const W =
    typeof language === 'string' ? (RECURRENCE_WORDS[language] ?? RECURRENCE_WORDS.en) : language;
  const n = r.interval;
  const forms = W.every[r.freq];
  const every = (n === 1 ? forms.one : forms.other).replace('{n}', String(n));
  const fill = (tpl: string, vars: Record<string, string>) =>
    tpl.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
  const list = (words: string[]): string =>
    words.length <= 1
      ? words.join('')
      : `${words.slice(0, -1).join(W.listSep)}${W.listAnd}${words[words.length - 1] ?? ''}`;
  switch (r.freq) {
    case 'daily':
      return every;
    case 'weekly': {
      const days = [...r.byWeekday].sort((a, b) => weekdayIndex(a) - weekdayIndex(b));
      if (n === 1 && days.join() === WORKWEEK.join()) return W.weekday;
      return fill(W.onDays, { every, days: list(days.map((d) => W.dayNames[d])) });
    }
    case 'monthly':
      if (r.monthMode === 'weekday' && r.anchor.weekday)
        return fill(W.onMonthWeekday, {
          every,
          week: W.week[String(r.anchor.week ?? 1) as keyof RecurrenceWords['week']] ?? W.week['1'],
          weekday: W.dayNames[r.anchor.weekday],
        });
      return fill(W.onMonthDay, { every, day: W.dayOfMonth(r.anchor.day ?? 1) });
    case 'yearly':
      return fill(W.onYearDay, {
        every,
        day: W.dayInDate(r.anchor.day ?? 1),
        month: W.monthNames[(r.anchor.month ?? 1) - 1] ?? '',
      });
  }
}
