/**
 * T20 Time spent (ux-spec 12A.13): form parsing (days, hours, minutes; 1 day = 24 h), entry
 * order, totals and spoken durations. Pure; unit-tested. Writes and the shared rules live in `@karyavali/shared` timeLogs.
 */
import {
  durationMinutes,
  formatDuration as formatDurationIn,
  parseYmd,
  splitDuration,
  TIME_LOG_LIMITS,
  timeTotals,
} from '@karyavali/shared';

import { localDayKey } from '@/data/dates';
import { getLocale, plural } from '@/i18n';

import { formatDayMonth } from './dates';
import { m3Strings as M } from '../m3-strings';

/** Keeps digits only, at most `max` characters (number pad fields). */
export function digitsOnly(text: string, max = 2): string {
  return text.replace(/\D/g, '').slice(0, max);
}

export type DurationFields = { days: string; hours: string; minutes: string };

/** The minutes the three fields add up to (hours capped at 23, minutes at 59; empty = 0). */
export function fieldsMinutes(f: DurationFields): number {
  return durationMinutes(Number(f.days || 0), Number(f.hours || 0), Number(f.minutes || 0));
}

/** Field texts for an entry loaded for editing (zero parts stay empty). */
export function fieldsFor(totalMinutes: number): DurationFields {
  const { days, hours, minutes } = splitDuration(totalMinutes);
  const text = (n: number) => (n ? String(n) : '');
  return { days: text(days), hours: text(hours), minutes: text(minutes) };
}

export type DurationCheck = 'empty' | 'too_long' | 'ok';

/** "Log time" is disabled until the duration is above 0; over 7 days shows the limit line. */
export function checkDuration(totalMinutes: number): DurationCheck {
  if (totalMinutes < TIME_LOG_LIMITS.minMinutes) return 'empty';
  if (totalMinutes > TIME_LOG_LIMITS.maxMinutes) return 'too_long';
  return 'ok';
}

/** Today and yesterday on this phone, as 'YYYY-MM-DD'. */
export function workDayKeys(nowMs: number): { today: string; yesterday: string } {
  const y = new Date(nowMs);
  y.setDate(y.getDate() - 1);
  return { today: localDayKey(nowMs), yesterday: localDayKey(y.getTime()) };
}

/** Local noon of a work date key (for formatting). */
export function workDateMs(key: string): number | null {
  const d = parseYmd(key);
  return d ? new Date(d.year, d.month - 1, d.day, 12).getTime() : null;
}

/** "Today", "Yesterday", else "Wed 3 Dec" (year when not this year). */
export function workDateLabel(key: string, nowMs: number): string {
  const { today, yesterday } = workDayKeys(nowMs);
  if (key === today) return M.time.today;
  if (key === yesterday) return M.time.yesterday;
  const ms = workDateMs(key);
  return ms == null ? key : formatDayMonth(ms, nowMs);
}

type EntryLike = { workDate: string; createdAtMs: number | null; id: string };

/** Newest work date first; within a day the newest entry first (a pending one counts as newest). */
export function sortEntries<T extends EntryLike>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    if (a.workDate !== b.workDate) return a.workDate < b.workDate ? 1 : -1;
    const ca = a.createdAtMs ?? Number.MAX_SAFE_INTEGER;
    const cb = b.createdAtMs ?? Number.MAX_SAFE_INTEGER;
    return cb - ca || a.id.localeCompare(b.id);
  });
}

/**
 * Total and per-person lines. The live entries are the truth once loaded (they include my offline
 * entries); before that the server's `timeLoggedMinutes` / `timeByPerson` on the task.
 */
export function timeSummary(input: {
  entries: readonly { personId: string; minutes: number }[] | null;
  task: { timeLoggedMinutes?: number; timeByPerson?: Record<string, number> };
}): { total: number; people: { personId: string; minutes: number }[] } {
  if (input.entries) {
    const t = timeTotals(input.entries.map((e) => ({ ...e, deletedAt: null })));
    return { total: t.total, people: t.ranked };
  }
  const byPerson = input.task.timeByPerson ?? {};
  const people = Object.entries(byPerson)
    .filter(([, m]) => typeof m === 'number' && m > 0)
    .map(([personId, minutes]) => ({ personId, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.personId.localeCompare(b.personId));
  return { total: input.task.timeLoggedMinutes ?? 0, people };
}

/** "1 day 4 hours 15 minutes", "1 hour", "45 minutes" (screen readers; matches formatDuration). */
export function spokenDuration(totalMinutes: number): string {
  const { days: d, hours: h, minutes: m } = splitDuration(totalMinutes);
  const parts: string[] = [];
  if (d) parts.push(plural(d, { one: M.time.dayOne, other: M.time.dayOther }));
  if (h) parts.push(plural(h, { one: M.time.hourOne, other: M.time.hourOther }));
  if (m || parts.length === 0)
    parts.push(plural(m, { one: M.time.minuteOne, other: M.time.minuteOther }));
  return parts.join(' ');
}

/** "2h 30m" / "2 h 30 min" / "2 Std. 30 Min." in the app language. */
export function formatDuration(totalMinutes: number): string {
  return formatDurationIn(totalMinutes, getLocale());
}
