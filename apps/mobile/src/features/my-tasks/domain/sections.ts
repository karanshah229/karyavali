import { isMyTask, isTaskComplete, personalProjectId } from '@karyavali/shared';

import { taskDueMs } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { addDays, dayDiff, dueState, formatDate, startOfDay } from '@/features/tasks/domain/dates';
import {
  countPicks,
  involvedPeople,
  matchesPicks,
  NO_PICKS,
  type Picks,
} from '@/features/tasks/domain/project-people';
import { priorityRank } from '@/features/tasks/domain/task-view';
import { formatMonthYear } from '@/i18n/format';

import { myTasksStrings as M } from '../strings';

/**
 * `mine` (KD-99): assigned to me, or in my Personal project. `created`: also the tasks I created
 * that nobody is assigned to. `not_created` (KD-76): tasks other people created and assigned to me. `to_approve` (KD-91): tasks
 * that wait for my approval, whoever they are assigned to; the caller passes those as `tasks`.
 */
export type ShowFilter = 'mine' | 'created' | 'not_created' | 'to_approve';
export type GroupBy = 'due' | 'project';
export type SortBy = 'due' | 'priority';

/** With the picked projects and people (KD-90); no picks = all. */
export type MyTasksOptions = Picks & {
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
  ...NO_PICKS,
};

export type SectionTone = 'default' | 'overdue';

export type MyTasksItem =
  | {
      type: 'header';
      key: string;
      title: string;
      count: number;
      tone: SectionTone;
      /** By project: a project seen only through assignments (person icon, 12.4.9). */
      taskOnly?: boolean;
      /** F-4a: Overdue and No due date fold; `expanded` false hides their rows. */
      collapsible?: boolean;
      expanded?: boolean;
    }
  | { type: 'waiting'; key: string; count: number; expanded: boolean }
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
  /** KD-94: finished, and someone else has to approve it. */
  waitsForApprover?: (task: TaskDoc) => boolean;
  completedExpanded?: boolean;
  /** M2 "Waiting on others" section open. */
  waitingExpanded?: boolean;
  /** Projects seen only through task assignments (By project headers get a person icon). */
  taskOnlyProjects?: ReadonlySet<string>;
  /** F-4a: collapsed sections ('overdue', 'no-date'): header with count, no rows. */
  collapsed?: ReadonlySet<string>;
  /** Searching: a subtask that matches is its own row, also when its parent matches too. */
  searching?: boolean;
};

/** Sections the user can fold (F-4a). */
export const COLLAPSIBLE_SECTIONS: readonly string[] = ['overdue', 'no-date'];

function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * F-4c search: every word of `query` is in the title or the task id ("ME-12"). Empty query
 * matches all.
 */
export function matchesMyTasksSearch(
  task: Pick<TaskDoc, 'title'>,
  shortId: string | null,
  query: string,
): boolean {
  const q = normalise(query.trim());
  if (!q) return true;
  const haystack = normalise(`${task.title} ${shortId ?? ''}`);
  return q.split(/\s+/).every((word) => haystack.includes(word));
}

/**
 * M2 "Waiting on others" (12.4.2, 12.15): an open Everyone completes task with 2+ assignees where
 * my part is done and someone else's is not.
 */
export function isWaitingOnOthers(t: TaskDoc, pid: string | null): boolean {
  if (!pid || t.statusCategory === 'done' || t.completion?.mode !== 'all') return false;
  const assignees = new Set(t.assigneeIds ?? []);
  // Finished by all: it waits for its approver (`waitsForApprover`), who may be me.
  if (isTaskComplete(t.completion, [...assignees])) return false;
  return assignees.size >= 2 && assignees.has(pid) && pid in (t.completion.doneBy ?? {});
}

const due = (t: TaskDoc) => taskDueMs(t);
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
  const sameYear = new Date(ms).getFullYear() === new Date(nowMs).getFullYear();
  return formatMonthYear(ms, !sameYear);
}

function pushSection(
  out: MyTasksItem[],
  key: string,
  title: string,
  tasks: TaskDoc[],
  tone: SectionTone = 'default',
  taskOnly = false,
  collapsed?: ReadonlySet<string>,
) {
  if (tasks.length === 0) return;
  const collapsible = COLLAPSIBLE_SECTIONS.includes(key);
  const expanded = !collapsible || !collapsed?.has(key);
  out.push({
    type: 'header',
    key: `h:${key}`,
    title,
    count: tasks.length,
    tone,
    ...(taskOnly ? { taskOnly } : {}),
    ...(collapsible ? { collapsible, expanded } : {}),
  });
  if (!expanded) return;
  for (const task of tasks)
    out.push({ type: 'task', key: `t:${key}:${task.projectId}/${task.id}`, task, section: key });
}

function showMatches(show: ShowFilter, task: TaskDoc, pid: string | null): boolean {
  if (show === 'to_approve') return true;
  if (show === 'mine') return isMyTask(task, pid);
  return (task.creatorId === pid) === (show === 'created');
}

/**
 * KD-99: a subtask is no row of its own while a task above it is in the list; it is seen in that
 * task. An open subtask stays when only a finished task is above it.
 */
function withoutNested(tasks: readonly TaskDoc[], isOpen: (t: TaskDoc) => boolean): TaskDoc[] {
  const shown = new Map(tasks.map((t) => [pinKey(t), t]));
  return tasks.filter((t) => {
    const above = [...(t.ancestorIds ?? []), ...(t.parentId ? [t.parentId] : [])];
    return !above.some((id) => {
      const parent = shown.get(`${t.projectId}/${id}`);
      return !!parent && (isOpen(parent) || !isOpen(t));
    });
  });
}

/** The tasks My Tasks shows, by what they need, each part in its order. The same for every view. */
function pickMyTasks(input: Input) {
  const { pid, options, pinned } = input;
  const lingering = input.lingering ?? new Set<string>();
  const archivedProjects = input.archivedProjects ?? new Set<string>();
  const isOpen = (t: TaskDoc) => t.statusCategory !== 'done' || lingering.has(t.id);
  const matching = input.tasks.filter(
    (t) =>
      !archivedProjects.has(t.projectId) &&
      showMatches(options.show, t, pid) &&
      matchesPicks(t, options, involvedPeople),
  );
  // What waits for my approval is a job per task, so a subtask stays visible there.
  const nest = !input.searching && options.show !== 'to_approve';
  const shown = nest ? withoutNested(matching, isOpen) : matching;
  const waiting = shown
    .filter(
      (t) =>
        isOpen(t) &&
        !lingering.has(t.id) &&
        (isWaitingOnOthers(t, pid) || input.waitsForApprover?.(t) === true),
    )
    .sort(compare(options.sort));
  const waitingIds = new Set(waiting.map((t) => t.id));
  const open = shown.filter((t) => isOpen(t) && !waitingIds.has(t.id)).sort(compare(options.sort));
  const done = shown
    .filter((t) => !isOpen(t))
    .sort((a, b) => (completedAt(b, pid) ?? 0) - (completedAt(a, pid) ?? 0));
  return {
    pinnedTasks: open.filter((t) => pinned.has(pinKey(t))),
    rest: open.filter((t) => !pinned.has(pinKey(t))),
    waiting,
    done,
  };
}

/**
 * KD-68: every task the Board and the Table show, in the List's order: pinned, the rest in the
 * chosen order, waiting on others, and with Completion "All" the completed ones.
 */
export function flatMyTasks(input: Input): TaskDoc[] {
  const { pinnedTasks, rest, waiting, done } = pickMyTasks(input);
  return [...pinnedTasks, ...rest, ...waiting, ...(input.options.showCompleted ? done : [])];
}

/** KD-68: a column of the My Tasks Board. Never empty. */
export type ProjectColumn = { projectId: string; tasks: TaskDoc[] };

/**
 * The My Tasks Board (KD-68): one column per project with a task to show, my Personal project
 * first, then A to Z, each in the order of `flatMyTasks`.
 */
export function buildProjectColumns(input: Input): ProjectColumn[] {
  const byProject = new Map<string, TaskDoc[]>();
  for (const t of flatMyTasks(input)) {
    const column = byProject.get(t.projectId);
    if (column) column.push(t);
    else byProject.set(t.projectId, [t]);
  }
  const personal = input.pid ? personalProjectId(input.pid) : null;
  const name = (id: string) => input.projectNames[id] ?? '';
  // Personal, then projects with a name, then ones this phone doesn't know (yet).
  const rank = (id: string) => (id === personal ? 0 : name(id) ? 1 : 2);
  return [...byProject]
    .map(([projectId, tasks]) => ({ projectId, tasks }))
    .sort(
      ({ projectId: a }, { projectId: b }) =>
        rank(a) - rank(b) ||
        name(a).localeCompare(name(b), undefined, { sensitivity: 'base' }) ||
        (a < b ? -1 : 1),
    );
}

/**
 * T1 My Tasks list as flat items for a virtualised list: Pinned · Overdue · Today · Upcoming (with
 * day sub-labels for 14 days, then months) · No due date · "Completed today (n)". Or one section
 * per project when grouped by project.
 */
export function buildMyTasks(input: Input): MyTasksItem[] {
  const { pid, nowMs, options } = input;
  const { pinnedTasks, rest, waiting, done } = pickMyTasks(input);

  const out: MyTasksItem[] = [];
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
      pushSection(
        out,
        `project-${projectId}`,
        input.projectNames[projectId] ?? '',
        list,
        'default',
        input.taskOnlyProjects?.has(projectId) ?? false,
      );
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
    pushSection(out, 'overdue', M.sections.overdue, overdue, 'overdue', false, input.collapsed);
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
    pushSection(
      out,
      'no-date',
      M.sections.noDate,
      [...noDate].sort(compare('priority')),
      'default',
      false,
      input.collapsed,
    );
  }

  if (waiting.length > 0) {
    const expanded = !!input.waitingExpanded;
    out.push({ type: 'waiting', key: 'waiting', count: waiting.length, expanded });
    if (expanded)
      for (const t of waiting)
        out.push({
          type: 'task',
          key: `t:waiting:${t.projectId}/${t.id}`,
          task: t,
          section: 'waiting',
        });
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
  searching = false,
):
  | 'firstRun'
  | 'allDone'
  | 'noneCreated'
  | 'noneFromOthers'
  | 'noneToApprove'
  | 'noMatch'
  | 'noneFiltered'
  | null {
  if (items.some((i) => i.type === 'waiting')) return null;
  // A collapsed section (F-4a) still counts as content.
  if (items.some((i) => i.type === 'header')) return null;
  if (items.some((i) => i.type === 'task' && i.section !== 'completed')) return null;
  if (tasks.length === 0) return options.show === 'to_approve' ? 'noneToApprove' : 'firstRun';
  // KD-90: also while searching, as either can be what hides the tasks.
  if (countPicks(options) > 0) return 'noneFiltered';
  if (searching) return 'noMatch';
  if (options.show === 'created') return 'noneCreated';
  if (options.show === 'not_created') return 'noneFromOthers';
  if (options.show === 'to_approve') return 'noneToApprove';
  return 'allDone';
}

/** A list section: its header (section title or the "Completed today" toggle) and its rows. */
export type MyTasksSection = {
  key: string;
  header: Extract<MyTasksItem, { type: 'header' | 'completed' | 'waiting' }>;
  data: Extract<MyTasksItem, { type: 'day' | 'task' }>[];
};

/**
 * Groups flat items into sections for a SectionList, so each sticky header is bound to its own
 * rows by structure (not by index), whatever the data changes.
 */
export function toSections(items: readonly MyTasksItem[]): MyTasksSection[] {
  const out: MyTasksSection[] = [];
  for (const item of items) {
    if (item.type === 'header' || item.type === 'completed' || item.type === 'waiting') {
      out.push({ key: item.key, header: item, data: [] });
    } else {
      out[out.length - 1]?.data.push(item);
    }
  }
  return out;
}
