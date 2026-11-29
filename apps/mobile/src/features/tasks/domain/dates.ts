import { taskStrings } from '../strings';

const DAY_MS = 86_400_000;

/** Local midnight of the day containing `ms`. */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days from `fromMs`'s day to `toMs`'s day (DST-safe). */
export function dayDiff(fromMs: number, toMs: number): number {
  const a = new Date(startOfDay(fromMs));
  const b = new Date(startOfDay(toMs));
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / DAY_MS);
}

/** Adds calendar days, keeping local time of day. */
export function addDays(ms: number, days: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

// Intl objects are costly to build: create once (vercel-react-native-skills js-hoist-intl).
let weekdayFmt: Intl.DateTimeFormat | null = null;
let dayMonthFmt: Intl.DateTimeFormat | null = null;
let dayMonthYearFmt: Intl.DateTimeFormat | null = null;
let timeFmt: Intl.DateTimeFormat | null = null;
let longWeekdayFmt: Intl.DateTimeFormat | null = null;

function weekday(ms: number): string {
  weekdayFmt ??= new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
  return weekdayFmt.format(ms);
}

function longWeekday(ms: number): string {
  longWeekdayFmt ??= new Intl.DateTimeFormat('en-GB', { weekday: 'long' });
  return longWeekdayFmt.format(ms);
}

/** "Fri 5 Dec" / "Fri 5 Dec 2027" (ux-spec §16.1). */
export function formatDayMonth(ms: number, nowMs: number): string {
  const sameYear = new Date(ms).getFullYear() === new Date(nowMs).getFullYear();
  if (sameYear) {
    dayMonthFmt ??= new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
    return `${weekday(ms)} ${dayMonthFmt.format(ms)}`;
  }
  dayMonthYearFmt ??= new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${weekday(ms)} ${dayMonthYearFmt.format(ms)}`;
}

/** Time in the device's 12/24-hour setting. */
export function formatTime(ms: number): string {
  timeFmt ??= new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  return timeFmt.format(ms);
}

/**
 * Relative date per ux-spec §16.1: "Today", "Tomorrow", "Yesterday", weekday for the next 6 days
 * ("Fri"), else "Fri 5 Dec" (year only when not this year). With `hasTime`, adds the time.
 */
export function formatDate(ms: number, nowMs: number, hasTime = false): string {
  const diff = dayDiff(nowMs, ms);
  let day: string;
  if (diff === 0) day = taskStrings.date.today;
  else if (diff === 1) day = taskStrings.date.tomorrow;
  else if (diff === -1) day = taskStrings.date.yesterday;
  else if (diff > 1 && diff < 7) day = weekday(ms);
  else day = formatDayMonth(ms, nowMs);
  return hasTime ? `${day} ${formatTime(ms)}` : day;
}

/** Screen-reader form: full weekday names ("Friday") instead of "Fri". */
export function formatDateSpoken(ms: number, nowMs: number, hasTime = false): string {
  const diff = dayDiff(nowMs, ms);
  if (diff > 1 && diff < 7) {
    const day = longWeekday(ms);
    return hasTime ? `${day} ${formatTime(ms)}` : day;
  }
  return formatDate(ms, nowMs, hasTime);
}

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none';

/**
 * Overdue = a date-only due date before today, or a timed due date already past.
 * Today = due today and not yet past.
 */
export function dueState(
  dueMs: number | null | undefined,
  nowMs: number,
  hasTime = false,
  done = false,
): DueState {
  if (dueMs == null) return 'none';
  const diff = dayDiff(nowMs, dueMs);
  if (!done) {
    if (diff < 0) return 'overdue';
    if (diff === 0 && hasTime && dueMs < nowMs) return 'overdue';
  }
  if (diff === 0) return 'today';
  // A done task is never shown as overdue.
  return 'upcoming';
}

/** Date-only values are stored at local noon so time zone shifts never move the day. */
export function dateOnly(ms: number): number {
  const d = new Date(ms);
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

export type DatePreset = 'today' | 'tomorrow' | 'nextWeek';

/** T5 quick options. "Next week" = next Monday (ux-spec T5). */
export function presetDate(preset: DatePreset, nowMs: number): number {
  if (preset === 'today') return dateOnly(nowMs);
  if (preset === 'tomorrow') return dateOnly(addDays(nowMs, 1));
  const dow = new Date(nowMs).getDay(); // 0 Sunday … 6 Saturday
  const untilMonday = (8 - dow) % 7 || 7;
  return dateOnly(addDays(nowMs, untilMonday));
}

/** Applies the time-of-day of `timeMs` to the day of `dayMs`. */
export function withTime(dayMs: number, timeMs: number): number {
  const day = new Date(dayMs);
  const time = new Date(timeMs);
  day.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return day.getTime();
}

/** Default time when "Add a time" is switched on: 9:00 (ux-spec E3). */
export function defaultTime(dayMs: number): number {
  const d = new Date(dayMs);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}
