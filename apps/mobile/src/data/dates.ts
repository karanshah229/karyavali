/** Local-day helpers for due dates (date-only by default, ux-spec A7). Pure, no Firebase. */
import {
  dateOnlyInstantMs,
  dueDateOf,
  parseYmd,
  startDateOf,
  type TimestampLike,
} from '@karyavali/shared';

import { millis } from './mappers';

const DAY = 86_400_000;

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole local days from today to `ms` (0 = today, -1 = yesterday). DST-safe. */
export function dayOffset(ms: number, nowMs: number): number {
  return Math.round((startOfDay(ms) - startOfDay(nowMs)) / DAY);
}

/**
 * Overdue: a date-only due date is overdue from the next day on; a timed one once its time passed.
 */
export function isOverdue(
  dueMs: number | null,
  hasTime: boolean | undefined,
  nowMs: number,
): boolean {
  if (dueMs == null) return false;
  return hasTime ? dueMs < nowMs : dayOffset(dueMs, nowMs) < 0;
}

export function isDueToday(dueMs: number | null, nowMs: number): boolean {
  return dueMs != null && dayOffset(dueMs, nowMs) === 0;
}

/**
 * ux-spec §16.1: "Today", "Tomorrow", "Yesterday", weekday for the next 6 days ("Fri"), else
 * "Fri 5 Dec"; year only when not the current year.
 */
export function formatDueDate(dueMs: number, nowMs: number): string {
  const offset = dayOffset(dueMs, nowMs);
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  if (offset === -1) return 'Yesterday';
  const date = new Date(dueMs);
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' });
  if (offset > 1 && offset < 7) return weekday;
  const sameYear = date.getFullYear() === new Date(nowMs).getFullYear();
  const dayMonth = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return `${weekday} ${dayMonth}`;
}

// ---------- floating date-only due and start dates (M3, ux-spec E60) ----------

/**
 * A date-only due or start date is a calendar day, the same in every time zone. The server keeps
 * `dueDate` / `startDate` ('YYYY-MM-DD'); new writes put `dueAt` at 12:00 UTC of that day. The UI
 * holds date-only values as local noon of the day (so `dayOffset`, `formatDueDate` and the date
 * sheet keep working), converting at the edges with the helpers below. Always read through
 * `taskDueMs` / `taskStartMs`, never `millis(task.dueAt)`.
 */

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of the local calendar day containing `ms`. */
export function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Local noon of a floating day, or null when `key` is not a date. */
export function localNoonOfDay(key: string | null | undefined): number | null {
  const d = parseYmd(key);
  return d ? new Date(d.year, d.month - 1, d.day, 12).getTime() : null;
}

type DueFields = {
  dueAt?: unknown;
  dueHasTime?: boolean | null;
  dueDate?: string | null;
  /** M3 Linked task: its due date is the original's (snapshot); the doc's own `dueAt` is null. */
  kind?: unknown;
  snapshot?: { dueAt?: unknown; dueHasTime?: boolean | null; dueDate?: string | null } | null;
};
type StartFields = { startAt?: unknown; startHasTime?: boolean | null; startDate?: string | null };

function msOf(v: unknown): number | null {
  if (typeof v === 'number') return v;
  return millis(v as TimestampLike | null | undefined);
}

/** The due date as the UI holds it: the instant when timed, local noon of the floating day otherwise. */
export function taskDueMs(task: DueFields): number | null {
  if (task.kind === 'mirror' && task.snapshot) return taskDueMs(task.snapshot);
  const ms = msOf(task.dueAt);
  if (ms == null) return null;
  if (task.dueHasTime === true) return ms;
  return localNoonOfDay(dueDateOf({ dueAt: ms, dueHasTime: false, dueDate: task.dueDate })) ?? ms;
}

/** Whether the due date has a time (a Linked task reads its original's). */
export function taskDueHasTime(task: DueFields): boolean {
  if (task.kind === 'mirror' && task.snapshot) return task.snapshot.dueHasTime === true;
  return task.dueHasTime === true;
}

/** Same for the start date. */
export function taskStartMs(task: StartFields): number | null {
  const ms = msOf(task.startAt);
  if (ms == null) return null;
  if (task.startHasTime === true) return ms;
  return (
    localNoonOfDay(startDateOf({ startAt: ms, startHasTime: false, startDate: task.startDate })) ??
    ms
  );
}

/**
 * What to store for a date the UI picked: a timed value stays the instant (no floating day); a
 * date-only value (any time on the local day) becomes that day at 12:00 UTC plus its 'YYYY-MM-DD'.
 */
export function dateWrite(
  valueMs: number | null,
  hasTime: boolean | undefined,
): { at: number | null; day: string | null } {
  if (valueMs == null) return { at: null, day: null };
  if (hasTime === true) return { at: valueMs, day: null };
  const day = localDayKey(valueMs);
  return { at: dateOnlyInstantMs(day), day };
}
