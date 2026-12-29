/**
 * Due-date reminders (I5, ux-spec P7 and 16.3; data-model E25). Pure time
 * math used by the `sendDueReminders` Function (every 15 minutes) and by the
 * app to explain when a reminder will come.
 *
 * - Timed due dates: reminded at the due time, 1 hour before or 1 day before
 *   (the person's `reminderLead`).
 * - Date-only due dates (a floating day, E60: 12:00 UTC or older local noon): reminded at 09:00
 *   in the person's time zone on the due date, or the day before with
 *   "1 day before".
 * - Who: assignees whose part is not done, or the creator when unassigned;
 *   never for tasks in a Done status, deleted or archived.
 * - Once per person per due date: `tasks/{t}.remindedFor[pid]` holds the
 *   due instant (ms) the reminder was sent for, so changing `dueAt` re-arms it.
 */
import { DATE_ONLY_REMINDER_HOUR, type ReminderKind, type ReminderLead } from './notifications';
import type { PersonId } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A reminder fired late (the job was down) is still sent within this grace after the due time. */
export const REMINDER_GRACE_MS = HOUR;
/** How often the scheduled Function runs. */
export const REMINDER_INTERVAL_MINUTES = 15;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function partsIn(ms: number, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  });
  const get = (type: string) =>
    Number(fmt.formatToParts(new Date(ms)).find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
  };
}

/** Offset (ms) of the zone from UTC at an instant. */
function offsetAt(ms: number, timeZone: string): number {
  const p = partsIn(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(ms / 60_000) * 60_000;
}

/** The instant of a wall-clock time in a zone (DST gaps resolve forward). */
export function zonedTimeToUtc(
  wall: { year: number; month: number; day: number; hour: number; minute?: number },
  timeZone: string,
): number {
  const guess = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute ?? 0);
  let ms = guess - offsetAt(guess, timeZone);
  const second = guess - offsetAt(ms, timeZone);
  if (second !== ms) ms = second;
  return ms;
}

/** Calendar date of an instant in a zone. */
export function zonedDate(
  ms: number,
  timeZone: string,
): { year: number; month: number; day: number } {
  const p = partsIn(ms, timeZone);
  return { year: p.year, month: p.month, day: p.day };
}

/** The instant this person should be reminded about a due date. */
export function reminderFireAt(
  due: { dueAtMs: number; dueHasTime: boolean },
  lead: ReminderLead,
  timeZone: string,
): number {
  if (due.dueHasTime) {
    if (lead === '1h') return due.dueAtMs - HOUR;
    if (lead === '1d') return due.dueAtMs - DAY;
    return due.dueAtMs;
  }
  const d = floatingDay(due.dueAtMs);
  const nine = zonedTimeToUtc({ ...d, hour: DATE_ONLY_REMINDER_HOUR }, timeZone);
  if (lead !== '1d') return nine;
  // 09:00 on the day before (computed on the calendar, DST-safe).
  const prev = zonedDate(Date.UTC(d.year, d.month - 1, d.day) - DAY / 2, 'UTC');
  return zonedTimeToUtc({ ...prev, hour: DATE_ONLY_REMINDER_HOUR }, timeZone);
}

/** After this instant the reminder is pointless (the task is overdue): it is skipped. */
export function reminderDeadline(
  due: { dueAtMs: number; dueHasTime: boolean },
  timeZone: string,
): number {
  if (due.dueHasTime) return due.dueAtMs + REMINDER_GRACE_MS;
  const d = floatingDay(due.dueAtMs);
  const next = zonedDate(Date.UTC(d.year, d.month - 1, d.day) + DAY + DAY / 2, 'UTC');
  return zonedTimeToUtc({ ...next, hour: 0 }, timeZone);
}

/** Which sentence: "due today" / "due at {time}" / "due tomorrow" (16.3). */
export function reminderKind(due: { dueHasTime: boolean }, lead: ReminderLead): ReminderKind {
  if (lead === '1d') return 'due_tomorrow';
  return due.dueHasTime ? 'due_at_time' : 'due_today';
}

/** Is a reminder due now for this person? */
export function reminderDue(input: {
  dueAtMs: number;
  dueHasTime: boolean;
  lead: ReminderLead;
  timeZone: string;
  nowMs: number;
  /** remindedFor[pid] on the task (the due instant last reminded), if any. */
  remindedForMs: number | null;
}): boolean {
  if (input.remindedForMs === input.dueAtMs) return false;
  const fire = reminderFireAt(input, input.lead, input.timeZone);
  return fire <= input.nowMs && input.nowMs < reminderDeadline(input, input.timeZone);
}

/**
 * Who is reminded about a task: assignees whose part is not done, or the
 * creator when it has no assignees. Nobody when the task is done, deleted or
 * archived, or waits for its approver (KD-94, `isWaitingForApproval`: checked by the caller, who
 * has the project).
 */
export function reminderRecipients(task: {
  assigneeIds?: readonly PersonId[] | null;
  creatorId?: PersonId | null;
  statusCategory?: string | null;
  completion?: { doneBy?: Record<string, unknown> | null } | null;
  deletedAt?: unknown;
  archived?: boolean | null;
}): PersonId[] {
  if (task.statusCategory === 'done' || task.deletedAt != null || task.archived === true) return [];
  const assignees = [...new Set((task.assigneeIds ?? []).filter(Boolean))];
  if (assignees.length === 0) return task.creatorId ? [task.creatorId] : [];
  const doneBy = task.completion?.doneBy ?? {};
  return assignees.filter((id) => !(id in doneBy));
}

/** Window of due instants the Function scans each run (date-only noon storage is ±12 h from local days). */
export function reminderScanWindow(nowMs: number): { fromMs: number; toMs: number } {
  return { fromMs: nowMs - 30 * HOUR, toMs: nowMs + 50 * HOUR };
}

/**
 * The floating calendar day of a date-only due instant (its UTC date; ux-spec
 * E60): the same day in every zone, for new writes (12:00 UTC) and older ones
 * (local noon).
 */
function floatingDay(ms: number): { year: number; month: number; day: number } {
  const dt = new Date(ms);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}
