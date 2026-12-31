/**
 * Pure board logic: filters, sort, grouping, drag ordering, status rules and project keys.
 * No Firebase here, so all of it is unit-tested (board.test.ts).
 */
import {
  fieldSortValue,
  firstColumnOf,
  isValidOrderKey,
  isWaitingForApproval,
  keyBetween,
  liveFieldDef,
  matchesFieldFilter,
  searchableFieldText,
  type Column,
  type FieldDef,
  type FieldFilterCriterion,
  type Priority,
  type ProjectForApprover,
  type StatusCategory,
} from '@karyavali/shared';

import { LS } from '@/features/board/m3-strings';
import { BS } from '@/features/board/strings';
import { FS } from '@/features/fields/strings';
import { fmt } from '@/i18n/format';

import { dayOffset, isDueToday, isOverdue, localDayKey, taskDueHasTime, taskDueMs } from './dates';
import { millis } from './mappers';

import type { TaskDoc } from './types';

// ---------- filters and sort (J3 chips, J4 sheet) ----------

/** `title`: M3 Table "Task" header (A–Z), also listed in J4. */
export const SORT_KEYS = [
  'manual',
  'dueAt',
  'priority',
  'createdAt',
  'updatedAt',
  'title',
] as const;
/** M4: Number, Date and Select fields sort as `field:{fieldId}` (12B.6). */
export type FieldKey = `field:${string}`;
export type SortKey = (typeof SORT_KEYS)[number] | FieldKey;
export const GROUP_KEYS = ['status', 'priority', 'due', 'tag', 'none'] as const;
/** M4: Select fields group the List as `field:{fieldId}` (12B.6). */
export type GroupKey = (typeof GROUP_KEYS)[number] | FieldKey;
/** `soon`: due in the next 3 days, not overdue (the former "Due soon" chip, F-5h). */
export const DUE_FILTERS = ['any', 'overdue', 'soon', 'today', 'week', 'none'] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];
export type PriorityFilter = Priority | 'none';
export const QUICK_CHIPS = ['dueSoon', 'overdue', 'high'] as const;
export type QuickChip = (typeof QUICK_CHIPS)[number];

export type BoardFilters = {
  sort: SortKey;
  direction: 'asc' | 'desc';
  /** List view only. */
  group: GroupKey;
  /** Status types to show. All three = no filter. */
  categories: StatusCategory[];
  /** Empty = all priorities. */
  priorities: PriorityFilter[];
  due: DueFilter;
  /** Tasks must carry every one of these tags (from J4 and tag chips). */
  tagIds: string[];
  /**
   * Former J3 quick chips (F-5h removed the chips row). Kept so old saved filters and stored
   * prefs still apply; `foldQuickChips` turns them into Due / Priority choices, and only a chip
   * that cannot be folded (it conflicts with the Due choice) stays here.
   */
  quick: QuickChip[];
  /**
   * M2 People filter (J4 "Assignee", J3 "Mine", J12 "Show their tasks"): tasks assigned to any of
   * these people. Empty = everyone. "Mine" is `[myPid]`.
   */
  assigneeIds: string[];
  /** KD-91: only tasks that wait for approval, whoever approves them. */
  waitingForApproval?: boolean;
  /** M4 (12B.6): custom field filters, fieldId → criterion (shared `matchesFieldFilter`). */
  fields?: Record<string, FieldFilterCriterion>;
};

/** Live field definitions of the project (M4), for field filters, sort, grouping and search. */
export type FieldDefs = Record<string, FieldDef<unknown>> | null | undefined;

/** The field id of a `field:{id}` sort or group key, else null. */
export function fieldIdOf(key: string | null | undefined): string | null {
  return typeof key === 'string' && key.startsWith('field:') && key.length > 6
    ? key.slice(6)
    : null;
}

function todayKeysOf(nowMs: number): { todayKey: string; weekEndKey: string } {
  const d = new Date(nowMs);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6, 12).getTime();
  return { todayKey: localDayKey(nowMs), weekEndKey: localDayKey(end) };
}

export const DEFAULT_FILTERS: BoardFilters = {
  sort: 'manual',
  direction: 'asc',
  group: 'status',
  categories: ['open', 'in_progress', 'done'],
  priorities: [],
  due: 'any',
  tagIds: [],
  quick: [],
  assigneeIds: [],
};

/** Number of active filters (badge on the "Filter" chip). Sort and group do not count. */
export function countActiveFilters(f: BoardFilters): number {
  let n = 0;
  if (f.categories.length < 3) n += 1;
  if (f.priorities.length > 0) n += 1;
  if (f.due !== 'any') n += 1;
  n += f.tagIds.length;
  n += f.quick.length;
  if ((f.assigneeIds ?? []).length > 0) n += 1;
  if (f.waitingForApproval) n += 1;
  n += Object.keys(f.fields ?? {}).length;
  return n;
}

export function isFiltered(f: BoardFilters, search = ''): boolean {
  return countActiveFilters(f) > 0 || search.trim().length > 0;
}

const DUE_SOON_DAYS = 3;
const HIGH_OR_ABOVE: PriorityFilter[] = ['urgent', 'high'];

/**
 * F-5h: the former quick chips as section choices. "Overdue" / "Due soon" become the Due choice
 * (when Due is Any), "High priority" becomes Priority Urgent + High (or narrows a Priority choice
 * to those). A chip that would change the result is kept in `quick`.
 */
export function foldQuickChips(f: BoardFilters): BoardFilters {
  if (!f.quick?.length) return f.quick ? f : { ...f, quick: [] };
  let { due, priorities } = f;
  const kept: QuickChip[] = [];
  for (const chip of f.quick) {
    if (chip === 'high') {
      const next = priorities.length
        ? priorities.filter((p) => HIGH_OR_ABOVE.includes(p))
        : [...HIGH_OR_ABOVE];
      if (next.length) priorities = next;
      else kept.push(chip);
      continue;
    }
    const target: DueFilter = chip === 'overdue' ? 'overdue' : 'soon';
    if (due === 'any' || due === target) due = target;
    else kept.push(chip);
  }
  return { ...f, due, priorities, quick: kept };
}

function normalise(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * True when the task passes the filters, the quick chips and the in-project search text. `project`
 * says who approves (KD-91).
 */
export function matchesFilters(
  task: TaskDoc,
  f: BoardFilters,
  nowMs: number,
  search = '',
  projectKey = '',
  fieldDefs?: FieldDefs,
  project?: ProjectForApprover | null,
): boolean {
  if (!f.categories.includes(task.statusCategory)) return false;
  if (f.waitingForApproval && !isWaitingForApproval(task, project)) return false;
  const fieldFilters = Object.entries(f.fields ?? {});
  if (fieldFilters.length) {
    const today = todayKeysOf(nowMs);
    for (const [fieldId, c] of fieldFilters)
      if (!matchesFieldFilter(task, fieldDefs, fieldId, c, today)) return false;
  }
  const priority: PriorityFilter = task.priority ?? 'none';
  if (f.priorities.length > 0 && !f.priorities.includes(priority)) return false;
  const due = taskDueMs(task);
  const overdue = isOverdue(due, taskDueHasTime(task), nowMs);
  switch (f.due) {
    case 'overdue':
      if (!overdue) return false;
      break;
    case 'soon':
      if (!dueSoon(due, overdue, nowMs)) return false;
      break;
    case 'today':
      if (!isDueToday(due, nowMs)) return false;
      break;
    case 'week':
      if (due == null || dayOffset(due, nowMs) < 0 || dayOffset(due, nowMs) > 6) return false;
      break;
    case 'none':
      if (due != null) return false;
      break;
    default:
      break;
  }
  if (f.tagIds.some((t) => !task.tagIds.includes(t))) return false;
  const people = f.assigneeIds ?? [];
  if (people.length > 0 && !people.some((id) => task.assigneeIds.includes(id))) return false;
  for (const chip of f.quick) {
    if (chip === 'overdue' && !overdue) return false;
    if (chip === 'high' && priority !== 'high' && priority !== 'urgent') return false;
    if (chip === 'dueSoon' && !dueSoon(due, overdue, nowMs)) return false;
  }
  const q = normalise(search.trim());
  if (q) {
    const id = task.number ? `${projectKey}-${task.number}` : '';
    // M4: Text values and Select option names are searched too (12B.6).
    const fieldText = fieldDefs ? searchableFieldText(fieldDefs, task.fields).join(' ') : '';
    const haystack = normalise(`${task.title} ${task.description ?? ''} ${id} ${fieldText}`);
    if (!q.split(/\s+/).every((word) => haystack.includes(word))) return false;
  }
  return true;
}

function dueSoon(due: number | null, overdue: boolean, nowMs: number): boolean {
  if (due == null || overdue) return false;
  const days = dayOffset(due, nowMs);
  return days >= 0 && days <= DUE_SOON_DAYS;
}

export const PRIORITY_RANK: Record<PriorityFilter, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

function compareOrder(a: TaskDoc, b: TaskDoc): number {
  if (a.order === b.order) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  return a.order < b.order ? -1 : 1;
}

/** What a date or priority sort compares; null (no due date) goes last. */
export function sortValue(t: TaskDoc, sort: SortKey): number | null {
  switch (sort) {
    case 'dueAt':
      return taskDueMs(t);
    case 'priority':
      return PRIORITY_RANK[t.priority ?? 'none'];
    case 'createdAt':
      return millis(t.createdAt) ?? Number.MAX_SAFE_INTEGER;
    case 'updatedAt':
      return millis(t.updatedAt) ?? Number.MAX_SAFE_INTEGER;
    default:
      return null;
  }
}

/** Sorts a column / section. Missing values (no due date) always go last. */
export function sortTasks(
  tasks: readonly TaskDoc[],
  sort: SortKey,
  direction: 'asc' | 'desc',
  fieldDefs?: FieldDefs,
) {
  const dir = direction === 'desc' ? -1 : 1;
  const list = [...tasks];
  if (sort === 'manual') return list.sort(compareOrder);
  const sortField = fieldIdOf(sort);
  if (sortField) {
    const def = liveFieldDef(fieldDefs, sortField);
    if (!def) return list.sort(compareOrder);
    // Empty values sort last in both directions (12B.6).
    const v = (t: TaskDoc) =>
      t.kind === 'mirror' ? null : fieldSortValue(def, t.fields?.[sortField]);
    return list.sort((a, b) => {
      const va = v(a);
      const vb = v(b);
      if (va == null && vb == null) return compareOrder(a, b);
      if (va == null) return 1;
      if (vb == null) return -1;
      if (va === vb) return compareOrder(a, b);
      return (va < vb ? -1 : 1) * dir;
    });
  }
  if (sort === 'title')
    return list.sort(
      (a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) * dir ||
        compareOrder(a, b),
    );
  const value = (t: TaskDoc) => sortValue(t, sort);
  return list.sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va == null && vb == null) return compareOrder(a, b);
    if (va == null) return 1;
    if (vb == null) return -1;
    if (va === vb) return compareOrder(a, b);
    return (va - vb) * dir;
  });
}

export type BoardColumn = { column: Column; tasks: TaskDoc[]; total: number };

/**
 * One entry per status in board order, with the visible (filtered, sorted) tasks. Tasks whose
 * column no longer exists fall into the first status of their type (or the first status), so no
 * task is ever invisible. `total` is the unfiltered count.
 */
export function groupByColumn(
  columns: readonly Column[],
  tasks: readonly TaskDoc[],
  f: BoardFilters,
  nowMs: number,
  search = '',
  projectKey = '',
  fieldDefs?: FieldDefs,
  project?: ProjectForApprover | null,
): BoardColumn[] {
  const known = new Set(columns.map((c) => c.id));
  const buckets = new Map<string, TaskDoc[]>(columns.map((c) => [c.id, []]));
  const totals = new Map<string, number>(columns.map((c) => [c.id, 0]));
  for (const task of tasks) {
    const columnId = known.has(task.columnId)
      ? task.columnId
      : (firstColumnOf(columns, task.statusCategory)?.id ?? columns[0]?.id);
    if (!columnId) continue;
    totals.set(columnId, (totals.get(columnId) ?? 0) + 1);
    if (matchesFilters(task, f, nowMs, search, projectKey, fieldDefs, project))
      buckets.get(columnId)?.push(task);
  }
  return columns.map((column) => ({
    column,
    tasks: sortTasks(buckets.get(column.id) ?? [], f.sort, f.direction, fieldDefs),
    total: totals.get(column.id) ?? 0,
  }));
}

export type ListSectionGroup = { key: string; title: string; tasks: TaskDoc[]; column?: Column };

/** List view sections for Group by Priority / Due date / Tag / None (Status uses groupByColumn). */
export function groupForList(
  tasks: readonly TaskDoc[],
  group: Exclude<GroupKey, 'status'>,
  f: BoardFilters,
  nowMs: number,
  tags: Record<string, { name: string }>,
  fieldDefs?: FieldDefs,
): ListSectionGroup[] {
  const sorted = sortTasks(tasks, f.sort, f.direction, fieldDefs);
  if (group === 'none') return [{ key: 'all', title: BS.listAll, tasks: sorted }];
  const groupField = fieldIdOf(group);
  if (groupField) {
    // M4: sections in option order, then "No {field}" (12B.6). Linked tasks have no fields.
    const def = liveFieldDef(fieldDefs, groupField);
    const options = def?.type === 'select' ? (def.options ?? []) : [];
    const out: ListSectionGroup[] = options.map((o) => ({ key: o.id, title: o.name, tasks: [] }));
    const none: ListSectionGroup = {
      key: '~none',
      title: fmt(FS.filters.noValue, { field: def?.name ?? '' }).trim(),
      tasks: [],
    };
    for (const t of sorted) {
      const v = t.kind === 'mirror' ? undefined : t.fields?.[groupField];
      (out.find((s) => s.key === v) ?? none).tasks.push(t);
    }
    return [...out, none].filter((x) => x.tasks.length > 0);
  }
  const sections = new Map<string, ListSectionGroup>();
  const add = (key: string, title: string, task: TaskDoc) => {
    const s = sections.get(key) ?? { key, title, tasks: [] };
    s.tasks.push(task);
    sections.set(key, s);
  };
  if (group === 'priority') {
    for (const p of ['urgent', 'high', 'medium', 'low', 'none'] as const) {
      sections.set(p, { key: p, title: BS.priority[p], tasks: [] });
    }
    for (const t of sorted) add(t.priority ?? 'none', BS.priority[t.priority ?? 'none'], t);
  } else if (group === 'due') {
    const order = ['overdue', 'today', 'week', 'later', 'none'];
    const titles: Record<string, string> = {
      overdue: BS.filters.dueOptions.overdue,
      today: BS.filters.dueOptions.today,
      week: BS.filters.dueOptions.week,
      later: FS.filters.later,
      none: BS.filters.dueOptions.none,
    };
    for (const k of order) sections.set(k, { key: k, title: titles[k] ?? k, tasks: [] });
    for (const t of sorted) {
      const due = taskDueMs(t);
      const k =
        due == null
          ? 'none'
          : isOverdue(due, taskDueHasTime(t), nowMs)
            ? 'overdue'
            : isDueToday(due, nowMs)
              ? 'today'
              : dayOffset(due, nowMs) <= 6
                ? 'week'
                : 'later';
      add(k, titles[k] ?? k, t);
    }
  } else {
    for (const t of sorted) {
      if (t.tagIds.length === 0) add('~none', LS.lanes.noTag, t);
      for (const id of t.tagIds) add(id, tags[id]?.name ?? LS.lanes.tag, t);
    }
    const untagged = sections.get('~none');
    if (untagged) {
      sections.delete('~none');
      sections.set('~none', untagged);
    }
  }
  return [...sections.values()].filter((s) => s.tasks.length > 0);
}

// ---------- drag ordering ----------

/**
 * Order key for dropping a task at `index` of a column's task list (the list must not contain
 * the moving task and must be in manual order). Recovers from duplicate or broken keys by
 * appending after the previous neighbour.
 */
export function orderAtIndex(siblings: readonly Pick<TaskDoc, 'order'>[], index: number): string {
  const i = Math.max(0, Math.min(index, siblings.length));
  const before = siblings[i - 1]?.order ?? null;
  const after = siblings[i]?.order ?? null;
  const b = before !== null && isValidOrderKey(before) ? before : null;
  const a = after !== null && isValidOrderKey(after) ? after : null;
  try {
    return keyBetween(b, a);
  } catch {
    return keyBetween(b, null);
  }
}

/** Order key that appends to the end of a column (new tasks, moves via "Move to"). */
export function orderAtEnd(siblings: readonly Pick<TaskDoc, 'order'>[]): string {
  let last: string | null = null;
  for (const s of siblings)
    if (isValidOrderKey(s.order) && (last === null || s.order > last)) last = s.order;
  return keyBetween(last, null);
}

// ---------- project keys (J2, J5) ----------

/** Uppercases and strips anything but A–Z and 0–9 (as typed in the Key field). */
export function sanitiseKey(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
}
