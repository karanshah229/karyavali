/**
 * Calendar dates (M3): floating date-only due dates (ux-spec E60), civil date
 * math for repeats and the daily summary, and zone helpers.
 *
 * A date-only due date is a calendar day, the same in every time zone. It is
 * stored as `dueAt` (an instant, for queries and older apps) plus `dueDate`
 * (`YYYY-MM-DD`, the floating day). New writes put `dueAt` at 12:00 UTC of
 * the day (`dateOnlyInstantMs`). Older writes stored local noon; the UTC date
 * of local noon is the same calendar day for every zone from UTC-11 to
 * UTC+11, so `floatingDateKey(dueAt)` reads both. Always compare date-only
 * dues by `dueDateOf(task)`, never by instant. Timed due dates stay instants.
 */
import type { TimestampLike, Weekday } from './types';
import { WEEKDAYS } from './types';
import { zonedDate, zonedTimeToUtc } from './reminders';

const DAY_MS = 86_400_000;

/** A calendar date (month 1–12). */
export interface Ymd {
  year: number;
  month: number;
  day: number;
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** `YYYY-MM-DD`. */
export function ymdKey(d: Ymd): string {
  return `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}`;
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse `YYYY-MM-DD` (a real calendar date), else null. */
export function parseYmd(key: unknown): Ymd | null {
  if (typeof key !== 'string') return null;
  const m = YMD.exec(key);
  if (!m) return null;
  const d = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  if (d.month < 1 || d.month > 12 || d.day < 1 || d.day > daysInMonth(d.year, d.month)) return null;
  return d;
}

export function isYmdKey(key: unknown): key is string {
  return parseYmd(key) !== null;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Days since 1970-01-01 of a calendar date. */
export function ymdToDayNumber(d: Ymd): number {
  return Math.round(Date.UTC(d.year, d.month - 1, d.day) / DAY_MS);
}

export function dayNumberToYmd(n: number): Ymd {
  const dt = new Date(n * DAY_MS);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

export function addDays(d: Ymd, n: number): Ymd {
  return dayNumberToYmd(ymdToDayNumber(d) + n);
}

/** b − a in days. */
export function daysBetween(a: Ymd, b: Ymd): number {
  return ymdToDayNumber(b) - ymdToDayNumber(a);
}

export function compareYmd(a: Ymd, b: Ymd): number {
  return ymdToDayNumber(a) - ymdToDayNumber(b);
}

/** Month arithmetic keeping the wanted day, clamped to the month's last day (A68). */
export function addMonthsClamped(year: number, month: number, add: number, wantDay: number): Ymd {
  const zero = year * 12 + (month - 1) + add;
  const y = Math.floor(zero / 12);
  const m = (zero % 12) + 1;
  return { year: y, month: m, day: Math.min(wantDay, daysInMonth(y, m)) };
}

/** Weekday of a calendar date ('mon'..'sun'). */
export function weekdayOf(d: Ymd): Weekday {
  const js = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7] as Weekday;
}

/** Index 0 (Monday) .. 6 (Sunday). */
export function weekdayIndex(w: Weekday): number {
  return WEEKDAYS.indexOf(w);
}

/** The Monday of the week of `d`. */
export function weekStart(d: Ymd): Ymd {
  return addDays(d, -weekdayIndex(weekdayOf(d)));
}

/**
 * The nth weekday of a month (week 1–4), or the last one (week -1). Null when
 * the month has no such day (never for 1–4 or -1).
 */
export function nthWeekdayOfMonth(
  year: number,
  month: number,
  weekday: Weekday,
  week: number,
): Ymd | null {
  const target = weekdayIndex(weekday);
  if (week === -1) {
    const last = { year, month, day: daysInMonth(year, month) };
    const back = (weekdayIndex(weekdayOf(last)) - target + 7) % 7;
    return addDays(last, -back);
  }
  const first = { year, month, day: 1 };
  const fwd = (target - weekdayIndex(weekdayOf(first)) + 7) % 7;
  const day = 1 + fwd + (week - 1) * 7;
  return day <= daysInMonth(year, month) ? { year, month, day } : null;
}

/** Which "nth weekday" a date is: 1–4, or -1 when it is the 5th of its kind ("last"). */
export function weekOfMonth(d: Ymd): number {
  const n = Math.floor((d.day - 1) / 7) + 1;
  return n >= 5 ? -1 : n;
}

// ---------------------------------------------------------------- floating dates

/** The floating calendar day of a date-only instant (its UTC date). */
export function floatingDateKey(ms: number): string {
  const dt = new Date(ms);
  return ymdKey({
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  });
}

/** The instant stored in `dueAt` for a date-only due date: 12:00 UTC of that day. */
export function dateOnlyInstantMs(key: string | Ymd): number {
  const d = typeof key === 'string' ? parseYmd(key) : key;
  if (!d) throw new RangeError(`not a date: ${typeof key === 'string' ? key : ymdKey(key)}`);
  return Date.UTC(d.year, d.month - 1, d.day, 12);
}

function msOf(v: unknown): number | null {
  if (v && typeof v === 'object' && typeof (v as TimestampLike).toMillis === 'function')
    return (v as TimestampLike).toMillis();
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' ? v : null;
}

/**
 * The floating day of a task's date-only due date, or null when it has no due
 * date or the due date has a time.
 */
export function dueDateOf(task: {
  dueAt?: unknown;
  dueHasTime?: boolean | null;
  dueDate?: string | null;
}): string | null {
  if (task.dueHasTime === true) return null;
  if (isYmdKey(task.dueDate)) return task.dueDate;
  const ms = msOf(task.dueAt);
  return ms === null ? null : floatingDateKey(ms);
}

/** The floating day of a date-only start date (see dueDateOf). */
export function startDateOf(task: {
  startAt?: unknown;
  startHasTime?: boolean | null;
  startDate?: string | null;
}): string | null {
  if (task.startHasTime === true) return null;
  if (isYmdKey(task.startDate)) return task.startDate;
  const ms = msOf(task.startAt);
  return ms === null ? null : floatingDateKey(ms);
}

/** The value `dueDate` / `startDate` should have for these fields (what onTaskWrite keeps). */
export function floatingDateFor(at: unknown, hasTime: boolean | null | undefined): string | null {
  if (hasTime === true) return null;
  const ms = msOf(at);
  return ms === null ? null : floatingDateKey(ms);
}

// ---------------------------------------------------------------- zones

/** The calendar day of an instant in a zone. */
export function zonedYmd(ms: number, timeZone: string): Ymd {
  return zonedDate(ms, timeZone);
}

/** Today's calendar day in a zone, `YYYY-MM-DD`. */
export function localTodayKey(nowMs: number, timeZone: string): string {
  return ymdKey(zonedDate(nowMs, timeZone));
}

/** The instant of a wall-clock time `HH:mm` on a calendar day in a zone (DST-safe). */
export function zonedInstant(d: Ymd, time: string, timeZone: string): number {
  const [h, m] = parseHm(time) ?? [0, 0];
  return zonedTimeToUtc({ ...d, hour: h, minute: m }, timeZone);
}

/** Start of a calendar day (00:00) in a zone. */
export function zonedDayStart(d: Ymd, timeZone: string): number {
  return zonedTimeToUtc({ ...d, hour: 0, minute: 0 }, timeZone);
}

/** `HH:mm` (00:00–23:59) → [hours, minutes], else null. */
export function parseHm(v: unknown): [number, number] | null {
  if (typeof v !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Wall-clock `HH:mm` of an instant in a zone. */
export function zonedHm(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0) % 24;
  return `${pad(get('hour'))}:${pad(Number(parts.find((p) => p.type === 'minute')?.value ?? 0))}`;
}
