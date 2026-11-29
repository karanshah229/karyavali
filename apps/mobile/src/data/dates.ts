/** Local-day helpers for due dates (date-only by default, ux-spec A7). Pure, no Firebase. */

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
