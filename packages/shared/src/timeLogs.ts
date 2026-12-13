/**
 * Time spent (M3: B13, decision #8; ux-spec 12A.13 T20, E52, A62). Log time
 * only: no estimates, no remaining time, no timer, no roll-up from subtasks.
 *
 * Storage: projects/{p}/tasks/{t}/timeLogs/{logId} (`TimeLog`), client
 * generated id. Who:
 * - Create: Owners and Members, and anyone assigned to the task (Viewers and
 *   task-only people included) on a live, unarchived task (not a Linked task).
 *   `personId` is the caller.
 * - Edit / delete (soft): the author only.
 * The onTimeLogWrite Function keeps `timeLoggedMinutes` and `timeByPerson` on
 * the task and writes History (`time_logged`, `time_edited`, `time_deleted`).
 * Logging time never notifies anyone. The phone sets `workDate` to today on
 * new entries (D10: no date field in T20); an edit keeps the entry's date.
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import { compareYmd, parseYmd } from './dates';
import type { Locale } from './locale';
import type { PersonId, TimeLog } from './types';
import { ContractError } from './validation';

/** 1 day = 24 h (D10). */
export const MINUTES_PER_DAY = 24 * 60;

export const TIME_LOG_LIMITS = {
  minMinutes: 1,
  /** "Log up to 7 days at a time." (D10b) */
  maxMinutes: 7 * MINUTES_PER_DAY,
  note: 200,
} as const;

/** Days + hours + minutes fields → minutes (hours field 0–23, minutes field 0–59). */
export function durationMinutes(days: number, hours: number, minutes: number): number {
  const d = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  const h = Number.isFinite(hours) ? Math.max(0, Math.min(23, Math.floor(hours))) : 0;
  const m = Number.isFinite(minutes) ? Math.max(0, Math.min(59, Math.floor(minutes))) : 0;
  return d * MINUTES_PER_DAY + h * 60 + m;
}

/** A duration split into whole days (24 h), hours and minutes. */
export function splitDuration(totalMinutes: number): {
  days: number;
  hours: number;
  minutes: number;
} {
  const total = Math.max(0, Math.round(totalMinutes));
  return {
    days: Math.floor(total / MINUTES_PER_DAY),
    hours: Math.floor((total % MINUTES_PER_DAY) / 60),
    minutes: total % 60,
  };
}

/** Why a duration can't be logged: 'required' (0) or 'too_long' (over 7 days), else null. */
export function validateDuration(minutes: unknown): 'required' | 'too_long' | 'invalid' | null {
  if (typeof minutes !== 'number' || !Number.isInteger(minutes)) return 'invalid';
  if (minutes < TIME_LOG_LIMITS.minMinutes) return 'required';
  if (minutes > TIME_LOG_LIMITS.maxMinutes) return 'too_long';
  return null;
}

/** Duration units per language (`{n}` is the number); `one` when the number is 1. */
export const DURATION_UNITS: Record<
  Locale,
  Record<'d' | 'h' | 'm', { one: string; other: string }>
> = {
  en: {
    d: { one: '{n}d', other: '{n}d' },
    h: { one: '{n}h', other: '{n}h' },
    m: { one: '{n}m', other: '{n}m' },
  },
  hi: {
    d: { one: '{n} दिन', other: '{n} दिन' },
    h: { one: '{n} घं', other: '{n} घं' },
    m: { one: '{n} मि', other: '{n} मि' },
  },
  fr: {
    d: { one: '{n} j', other: '{n} j' },
    h: { one: '{n} h', other: '{n} h' },
    m: { one: '{n} min', other: '{n} min' },
  },
  de: {
    d: { one: '{n} T.', other: '{n} T.' },
    h: { one: '{n} Std.', other: '{n} Std.' },
    m: { one: '{n} Min.', other: '{n} Min.' },
  },
};

/**
 * "45m", "2h", "2h 30m", "1d 2h 30m", "3d", "1d 15m": days once a total reaches 24 h. Other
 * languages: "2 h 30 min" (fr), "2 Std. 30 Min." (de), "2 घं 30 मि" (hi).
 */
export function formatDuration(totalMinutes: number, locale: Locale = 'en'): string {
  const U = DURATION_UNITS[locale] ?? DURATION_UNITS.en;
  const { days, hours, minutes } = splitDuration(totalMinutes);
  const unit = (k: 'd' | 'h' | 'm', n: number) =>
    (n === 1 ? U[k].one : U[k].other).replace('{n}', String(n));
  const parts: string[] = [];
  if (days) parts.push(unit('d', days));
  if (hours) parts.push(unit('h', hours));
  if (minutes || parts.length === 0) parts.push(unit('m', minutes));
  return parts.join(' ');
}

function checkWorkDate(workDate: string, todayKey: string): void {
  const d = parseYmd(workDate);
  const today = parseYmd(todayKey);
  if (!d || !today) throw new ContractError('invalid', 'workDate');
  if (compareYmd(d, today) > 0) throw new ContractError('not_allowed', 'workDate');
}

function checkNote(note: string | null | undefined): string | null {
  if (note == null) return null;
  const t = note.trim();
  if (t.length > TIME_LOG_LIMITS.note) throw new ContractError('too_long', 'note');
  return t.length ? t : null;
}

/**
 * A new time entry. `todayKey` is today's date on the phone (`localTodayKey`);
 * future work dates are refused (T5 disables them).
 */
export function buildTimeLog<TS = ServerTimeMarker>(
  input: {
    personId: PersonId;
    minutes: number;
    workDate: string;
    todayKey: string;
    note?: string | null;
  },
  now?: TS,
): TimeLog<TS> {
  if (!input.personId) throw new ContractError('required', 'personId');
  const code = validateDuration(input.minutes);
  if (code) throw new ContractError(code, 'minutes');
  checkWorkDate(input.workDate, input.todayKey);
  const t = serverTimeOr(now);
  return {
    personId: input.personId,
    minutes: input.minutes,
    note: checkNote(input.note),
    workDate: input.workDate,
    createdAt: t,
    updatedAt: t,
    deletedAt: null,
    lastModifiedBy: input.personId,
  };
}

/** Edit my entry ("Editing entry" → "Save"). */
export function editTimeLog<TS = ServerTimeMarker>(
  actorId: PersonId,
  changes: { minutes?: number; workDate?: string; note?: string | null },
  todayKey: string,
  now?: TS,
): Patch<TS> {
  const f: Record<string, unknown> = {};
  if (changes.minutes !== undefined) {
    const code = validateDuration(changes.minutes);
    if (code) throw new ContractError(code, 'minutes');
    f.minutes = changes.minutes;
  }
  if (changes.workDate !== undefined) {
    checkWorkDate(changes.workDate, todayKey);
    f.workDate = changes.workDate;
  }
  if (changes.note !== undefined) f.note = checkNote(changes.note);
  return stampPatch(actorId, serverTimeOr(now), f);
}

/** Delete my entry (soft; History keeps a record). */
export function deleteTimeLog<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { deletedAt: t });
}

/** Total and per-person minutes of live entries (largest first), as the Function computes them. */
export function timeTotals(
  logs: readonly Pick<TimeLog<unknown>, 'personId' | 'minutes' | 'deletedAt'>[],
): {
  total: number;
  byPerson: Record<PersonId, number>;
  ranked: { personId: PersonId; minutes: number }[];
} {
  const byPerson: Record<PersonId, number> = {};
  let total = 0;
  for (const l of logs) {
    if (l.deletedAt != null || typeof l.minutes !== 'number' || !l.personId) continue;
    total += l.minutes;
    byPerson[l.personId] = (byPerson[l.personId] ?? 0) + l.minutes;
  }
  const ranked = Object.entries(byPerson)
    .map(([personId, minutes]) => ({ personId, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.personId.localeCompare(b.personId));
  return { total, byPerson, ranked };
}

/** Who may log time on a task (12A.1): editors, or anyone assigned to it; never on Linked tasks. */
export function canLogTime(input: {
  role: 'owner' | 'member' | 'viewer' | null;
  isAssignee: boolean;
  task: { kind?: string; archived?: boolean; deletedAt?: unknown };
  projectArchived: boolean;
}): boolean {
  if (input.task.kind === 'mirror' || input.task.archived === true || input.task.deletedAt != null)
    return false;
  if (input.projectArchived) return false;
  return input.role === 'owner' || input.role === 'member' || input.isAssignee;
}
