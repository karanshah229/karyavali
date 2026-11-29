import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { addDays, dayDiff, dueState, formatDate, startOfDay } from '@/features/tasks/domain/dates';
import { priorityRank } from '@/features/tasks/domain/task-view';

import { myTasksStrings as M } from '../strings';

export type ShowFilter = 'mine' | 'created';
export type GroupBy = 'due' | 'project';
export type SortBy = 'due' | 'priority';

export type MyTasksOptions = {
  show: ShowFilter;
  group: GroupBy;
  sort: SortBy;
  showCompleted: boolean;
};

export const DEFAULT_OPTIONS: MyTasksOptions = {
  show: 'mine',
  group: 'due',
  sort: 'due',
  showCompleted: false,
};

export type SectionTone = 'default' | 'overdue';

export type MyTasksItem =
  | { type: 'header'; key: string; title: string; count: number; tone: SectionTone }
  | { type: 'day'; key: string; label: string }
  | { type: 'task'; key: string; task: TaskDoc; section: string }
  | { type: 'completed'; key: string; count: number; expanded: boolean };

type Input = {
  tasks: readonly TaskDoc[];
  pid: string | null;
  projectNames: Readonly<Record<string, string>>;
  pinned: ReadonlySet<string>;
  nowMs: number;
  options: MyTasksOptions;
  /** Tasks just completed from a row: kept in place for 1.5 s (ux-spec 9.2). */
  lingering?: ReadonlySet<string>;
  /** Projects that are archived: their tasks never show in My Tasks (owner decision). */
  archivedProjects?: ReadonlySet<string>;
  completedExpanded?: boolean;
};

const due = (t: TaskDoc) => millis(t.dueAt ?? null);
const created = (t: TaskDoc) => millis(t.createdAt ?? null) ?? 0;
const pinKey = (t: TaskDoc) => `${t.projectId}/${t.id}`;

function compare(sort: SortBy) {
  return (a: TaskDoc, b: TaskDoc) => {
    const byDue = (due(a) ?? Infinity) - (due(b) ?? Infinity);
    const byPriority = priorityRank(a.priority) - priorityRank(b.priority);
    if (sort === 'priority') return byPriority || byDue || created(a) - created(b);
    return byDue || byPriority || created(a) - created(b);
  };
}

/** When a task was completed: my doneBy time, else its last update. */
function completedAt(t: TaskDoc, pid: string | null): number | null {
  const mine = pid ? t.completion?.doneBy?.[pid] : undefined;
  return millis(mine ?? null) ?? millis(t.updatedAt ?? null);
}

function monthLabel(ms: number, nowMs: number): string {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(nowMs).getFullYear();
  return d.toLocaleDateString('en-GB', { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

function pushSection(
  out: MyTasksItem[],
  key: string,
  title: string,
  tasks: TaskDoc[],
  tone: SectionTone = 'default',
) {
  if (tasks.length === 0) return;
  out.push({ type: 'header', key: `h:${key}`, title, count: tasks.length, tone });
  for (const task of tasks)
    out.push({ type: 'task', key: `t:${key}:${task.projectId}/${task.id}`, task, section: key });
}

/**
 * T1 My Tasks list as flat items for a virtualised list: Pinned · Overdue · Today · Upcoming (with
 * day sub-labels for 14 days, then months) · No due date · "Completed today (n)". Or one section
 * per project when grouped by project.
 */
export function buildMyTasks(input: Input): MyTasksItem[] {
  const { pid, nowMs, options, pinned } = input;
  const lingering = input.lingering ?? new Set<string>();
  const archivedProjects = input.archivedProjects ?? new Set<string>();
  const shown = input.tasks.filter(
    (t) => !archivedProjects.has(t.projectId) && (options.show === 'mine' || t.creatorId === pid),
  );
  const isOpen = (t: TaskDoc) => t.statusCategory !== 'done' || lingering.has(t.id);
  const open = shown.filter(isOpen).sort(compare(options.sort));
  const done = shown
    .filter((t) => !isOpen(t))
    .sort((a, b) => (completedAt(b, pid) ?? 0) - (completedAt(a, pid) ?? 0));

  const out: MyTasksItem[] = [];
  const pinnedTasks = open.filter((t) => pinned.has(pinKey(t)));
  const rest = open.filter((t) => !pinned.has(pinKey(t)));
  pushSection(out, 'pinned', M.sections.pinned, pinnedTasks);

  if (options.group === 'project') {
    const byProject = new Map<string, TaskDoc[]>();
    for (const t of rest) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
    const ordered = [...byProject.entries()].sort(([a], [b]) =>
      (input.projectNames[a] ?? '').localeCompare(input.projectNames[b] ?? '', undefined, {
        sensitivity: 'base',
      }),
    );
    for (const [projectId, list] of ordered)
      pushSection(out, `project-${projectId}`, input.projectNames[projectId] ?? '', list);
  } else {
    const overdue: TaskDoc[] = [];
    const today: TaskDoc[] = [];
    const upcoming: TaskDoc[] = [];
    const noDate: TaskDoc[] = [];
    for (const t of rest) {
      const state = dueState(due(t), nowMs, t.dueHasTime === true);
      if (state === 'overdue') overdue.push(t);
      else if (state === 'today') today.push(t);
      else if (state === 'upcoming') upcoming.push(t);
      else noDate.push(t);
    }
    pushSection(out, 'overdue', M.sections.overdue, overdue, 'overdue');
    pushSection(out, 'today', M.sections.today, today);
    if (upcoming.length > 0) {
      out.push({
        type: 'header',
        key: 'h:upcoming',
        title: M.sections.upcoming,
        count: upcoming.length,
        tone: 'default',
      });
      // In due order (whatever the sort), so day labels group cleanly.
      const byDay = [...upcoming].sort(
        (a, b) => (due(a) ?? 0) - (due(b) ?? 0) || compare(options.sort)(a, b),
      );
      const horizon = startOfDay(addDays(nowMs, 15));
      let lastLabel = '';
      for (const t of byDay) {
        const ms = due(t) as number;
        const label = ms < horizon ? formatDate(ms, nowMs) : monthLabel(ms, nowMs);
        if (label !== lastLabel) {
          out.push({ type: 'day', key: `d:${label}`, label });
          lastLabel = label;
        }
        out.push({
          type: 'task',
          key: `t:upcoming:${t.projectId}/${t.id}`,
          task: t,
          section: 'upcoming',
        });
      }
    }
    // No due date: by priority, then created (ux-spec T1).
    pushSection(out, 'no-date', M.sections.noDate, [...noDate].sort(compare('priority')));
  }

  const completed = options.showCompleted
    ? done
    : done.filter((t) => {
        const at = completedAt(t, pid);
        return at != null && dayDiff(nowMs, at) === 0;
      });
  if (completed.length > 0) {
    const expanded = options.showCompleted || !!input.completedExpanded;
    out.push({ type: 'completed', key: 'completed', count: completed.length, expanded });
    if (expanded)
      for (const t of completed)
        out.push({
          type: 'task',
          key: `t:completed:${t.projectId}/${t.id}`,
          task: t,
          section: 'completed',
        });
  }
  return out;
}

/** Which empty state applies, or null when the list has content (ux-spec T1 states). */
export function myTasksEmptyState(
  tasks: readonly TaskDoc[],
  items: readonly MyTasksItem[],
  options: MyTasksOptions,
): 'firstRun' | 'allDone' | 'noneCreated' | null {
  if (items.some((i) => i.type === 'task' && i.section !== 'completed')) return null;
  if (tasks.length === 0) return 'firstRun';
  if (options.show === 'created') return 'noneCreated';
  return 'allDone';
}

/** A list section: its header (section title or the "Completed today" toggle) and its rows. */
export type MyTasksSection = {
  key: string;
  header: Extract<MyTasksItem, { type: 'header' | 'completed' }>;
  data: Extract<MyTasksItem, { type: 'day' | 'task' }>[];
};

/**
 * Groups flat items into sections for a SectionList, so each sticky header is bound to its own
 * rows by structure (not by index), whatever the data changes.
 */
export function toSections(items: readonly MyTasksItem[]): MyTasksSection[] {
  const out: MyTasksSection[] = [];
  for (const item of items) {
    if (item.type === 'header' || item.type === 'completed') {
      out.push({ key: item.key, header: item, data: [] });
    } else {
      out[out.length - 1]?.data.push(item);
    }
  }
  return out;
}
