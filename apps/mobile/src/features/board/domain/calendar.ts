/**
 * J15 Calendar view (ux-spec 12A.11): month grid, tasks per due day, agenda order, overdue days,
 * the reschedule date and the day labels. Date-only due dates are floating calendar days; timed
 * ones sit on their local day on this phone. Pure, unit-tested (calendar.test.ts).
 */
import { PRIORITY_RANK } from '@/data/board';
import { localDayKey, localNoonOfDay, taskDueHasTime, taskDueMs } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { LS } from '../m3-strings';

export type GridDay = { key: string; day: number; inMonth: boolean };

/** Month as weeks of 7 days, starting on `weekStart` (0 = Sunday … 6 = Saturday). 5–6 rows. */
export function monthGrid(year: number, month: number, weekStart: number): GridDay[][] {
  const first = new Date(year, month, 1, 12);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate();
  const rows = Math.ceil((lead + daysInMonth) / 7);
  const weeks: GridDay[][] = [];
  for (let w = 0; w < rows; w++) {
    const week: GridDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(year, month, 1 - lead + w * 7 + i, 12);
      week.push({
        key: localDayKey(d.getTime()),
        day: d.getDate(),
        inMonth: d.getMonth() === month,
      });
    }
    weeks.push(week);
  }
  return weeks;
}

/** The 7 days of the week containing `key`. */
export function weekOf(key: string, weekStart: number): GridDay[] {
  const noon = localNoonOfDay(key) ?? Date.now();
  const d = new Date(noon);
  const lead = (d.getDay() - weekStart + 7) % 7;
  const month = d.getMonth();
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - lead + i, 12);
    return { key: localDayKey(x.getTime()), day: x.getDate(), inMonth: x.getMonth() === month };
  });
}

/** Weekday short names in grid order ("Mon" … "Sun" for a Monday start). */
export function weekdayNames(weekStart: number, style: 'short' | 'narrow' = 'short'): string[] {
  const f = new Intl.DateTimeFormat('en-GB', { weekday: style });
  // 2026-11-29 is a Sunday.
  return Array.from({ length: 7 }, (_, i) =>
    f.format(new Date(2026, 10, 29 + ((weekStart + i) % 7), 12)),
  );
}

/** "December 2026". */
export function monthTitle(year: number, month: number): string {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(
    new Date(year, month, 1, 12),
  );
}

export function addMonths(ym: { year: number; month: number }, delta: number) {
  const d = new Date(ym.year, ym.month + delta, 1, 12);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function ymOf(key: string): { year: number; month: number } {
  const ms = localNoonOfDay(key) ?? Date.now();
  const d = new Date(ms);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** Local day key of a task's due date, or null. */
export function dueDayKey(task: TaskDoc): string | null {
  const ms = taskDueMs(task);
  return ms == null ? null : localDayKey(ms);
}

export type CalendarBuckets = { byDay: Map<string, TaskDoc[]>; undated: TaskDoc[] };

/** Tasks per due day, plus the undated ones. Start dates are not drawn (A60). */
export function bucketByDay(tasks: readonly TaskDoc[]): CalendarBuckets {
  const byDay = new Map<string, TaskDoc[]>();
  const undated: TaskDoc[] = [];
  for (const t of tasks) {
    const key = dueDayKey(t);
    if (!key) {
      undated.push(t);
      continue;
    }
    const list = byDay.get(key) ?? [];
    list.push(t);
    byDay.set(key, list);
  }
  return { byDay, undated };
}

/** Agenda order: timed first by time, then date-only by priority (then title). */
export function agendaOrder(tasks: readonly TaskDoc[]): TaskDoc[] {
  return [...tasks].sort((a, b) => {
    const at = taskDueHasTime(a);
    const bt = taskDueHasTime(b);
    if (at !== bt) return at ? -1 : 1;
    if (at && bt) return (taskDueMs(a) ?? 0) - (taskDueMs(b) ?? 0);
    const pr = PRIORITY_RANK[b.priority ?? 'none'] - PRIORITY_RANK[a.priority ?? 'none'];
    return pr || a.title.localeCompare(b.title);
  });
}

export type DayStat = { count: number; overdue: number };

/** Count per day, and open tasks on past days (shown in --destructive). */
export function dayStats(
  byDay: ReadonlyMap<string, readonly TaskDoc[]>,
  todayKey: string,
): Map<string, DayStat> {
  const out = new Map<string, DayStat>();
  for (const [key, list] of byDay) {
    const past = key < todayKey;
    out.set(key, {
      count: list.length,
      overdue: past ? list.filter((t) => t.statusCategory !== 'done').length : 0,
    });
  }
  return out;
}

/**
 * The new due date for a drop on `key`: a set time is kept (local wall clock), a date-only due
 * date becomes that day. Returns the UI value (date-only = local noon) for `updateTask`.
 */
export function rescheduleTo(task: TaskDoc, key: string): { dueAt: number; dueHasTime: boolean } {
  const noon = localNoonOfDay(key) ?? Date.now();
  const timed = taskDueHasTime(task);
  const current = taskDueMs(task);
  if (!timed || current == null) return { dueAt: noon, dueHasTime: false };
  const old = new Date(current);
  const day = new Date(noon);
  return {
    dueAt: new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      old.getHours(),
      old.getMinutes(),
    ).getTime(),
    dueHasTime: true,
  };
}

/** "Friday 5 December, 3 tasks, 1 overdue, selected". */
export function dayLabel(key: string, stat: DayStat | undefined, selected: boolean): string {
  const ms = localNoonOfDay(key) ?? 0;
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(ms)
    .replace(',', '');
  const count = stat?.count ?? 0;
  const parts = [
    date,
    count === 0
      ? LS.calendar.noTasks
      : count === 1
        ? LS.calendar.tasksOne
        : fmt(LS.calendar.tasks, { n: count }),
    stat && stat.overdue > 0
      ? stat.overdue === 1
        ? LS.calendar.overdueOne
        : fmt(LS.calendar.overdue, { n: stat.overdue })
      : null,
    selected ? LS.calendar.selected : null,
  ];
  return parts.filter(Boolean).join(', ');
}

/** Agenda header: "Friday, 5 December". */
export function agendaTitle(key: string): string {
  const ms = localNoonOfDay(key) ?? 0;
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(ms);
}

/** Time shown first on timed agenda rows ("09:30"). */
export function agendaTime(task: TaskDoc): string | null {
  if (!taskDueHasTime(task)) return null;
  const ms = taskDueMs(task);
  if (ms == null) return null;
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms);
}

/** Week start from expo-localization's `firstWeekday` (1 = Sunday … 7 = Saturday). */
export function weekStartFrom(firstWeekday: number | null | undefined): number {
  if (!firstWeekday || firstWeekday < 1 || firstWeekday > 7) return 1;
  return (firstWeekday - 1) % 7;
}
