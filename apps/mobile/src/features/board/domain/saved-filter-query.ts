/**
 * Saved filters (ux-spec 12.14): the mapping between what J3/J4 and My Tasks hold on the phone
 * and the stored `SavedFilterQuery` (packages/shared savedFilters.ts), "is it active", and the
 * prefilled name. Pure, unit-tested (saved-filter-query.test.ts).
 *
 * `quick` (J3 quick chips), `groupBy` and `showCompleted` (My Tasks view) are part of the shared
 * type since ef5043b (validated by `checkSavedFilterQuery`).
 */
import {
  ContractError,
  type DueFilter as StoredDue,
  type SavedFilterQuery,
} from '@karyavali/shared';

import {
  DEFAULT_FILTERS,
  DUE_FILTERS,
  fieldIdOf,
  foldQuickChips,
  GROUP_KEYS,
  QUICK_CHIPS,
  SORT_KEYS,
  type BoardFilters,
  type DueFilter,
} from '@/data/board';
import type { MyTasksOptions } from '@/features/my-tasks/domain/sections';
import { APS } from '@/features/tasks/approval-strings';
import { fmt } from '@/i18n';

import { BS } from '../strings';
import { doneFilterLabel } from './done-filter';

/** The stored query (shared type; kept as an alias for the app's call sites). */
export type StoredQuery = SavedFilterQuery;

const DUE_TO_STORED: Partial<Record<DueFilter, StoredDue>> = {
  overdue: 'overdue',
  today: 'today',
  week: 'this_week',
  none: 'no_date',
};
const STORED_TO_DUE: Record<StoredDue, DueFilter> = {
  overdue: 'overdue',
  today: 'today',
  this_week: 'week',
  no_date: 'none',
};

/** Drops defaults so equal views give equal queries (and the doc stays small). */
function compact<T extends object>(q: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === false) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out as T;
}

// ---------- J3 / J4 ----------

/** J3/J4 state → stored query (defaults left out). */
export function boardToQuery(f: BoardFilters): StoredQuery {
  const sort =
    f.sort === DEFAULT_FILTERS.sort && f.direction === DEFAULT_FILTERS.direction
      ? undefined
      : `${f.sort}:${f.direction}`;
  const due = DUE_TO_STORED[f.due];
  return compact<StoredQuery>({
    sort,
    group: f.group === DEFAULT_FILTERS.group ? undefined : f.group,
    statusTypes: f.categories.length < 3 ? [...f.categories] : undefined,
    priorities: [...f.priorities],
    due: due ? [due] : undefined,
    tagIds: [...f.tagIds],
    assigneeIds: [...(f.assigneeIds ?? [])],
    waitingForApproval: f.waitingForApproval || undefined,
    // Due "Due soon" has no stored Due value: it is stored as the former quick chip (F-5h).
    quick:
      f.due === 'soon' && !f.quick.includes('dueSoon') ? [...f.quick, 'dueSoon'] : [...f.quick],
    // M4 (E69): field filters are saved with the rest.
    fields: f.fields && Object.keys(f.fields).length ? { ...f.fields } : undefined,
  });
}

/**
 * Stored query → J3/J4 state (unknown values fall back to the default). Former quick chips
 * ("Overdue", "Due soon", "High priority") come back as Due / Priority choices (F-5h).
 */
export function queryToBoard(q: StoredQuery): BoardFilters {
  return foldQuickChips(rawQueryToBoard(q));
}

function rawQueryToBoard(q: StoredQuery): BoardFilters {
  // "{sort}:{dir}"; M4 field sorts are "field:{id}:{dir}".
  const rawSort = q.sort ?? '';
  const cut = rawSort.lastIndexOf(':');
  const sortKey = cut > 0 ? rawSort.slice(0, cut) : rawSort;
  const dir = cut > 0 ? rawSort.slice(cut + 1) : '';
  const sort =
    (SORT_KEYS as readonly string[]).includes(sortKey) || fieldIdOf(sortKey)
      ? (sortKey as BoardFilters['sort'])
      : DEFAULT_FILTERS.sort;
  const group =
    (GROUP_KEYS as readonly string[]).includes(q.group ?? '') || fieldIdOf(q.group)
      ? (q.group as BoardFilters['group'])
      : DEFAULT_FILTERS.group;
  const stored = q.due?.[0];
  const due = stored && STORED_TO_DUE[stored] ? STORED_TO_DUE[stored] : 'any';
  return {
    sort,
    direction: dir === 'desc' ? 'desc' : 'asc',
    group,
    categories: q.statusTypes?.length ? [...q.statusTypes] : [...DEFAULT_FILTERS.categories],
    priorities: [...(q.priorities ?? [])],
    due: (DUE_FILTERS as readonly string[]).includes(due) ? due : 'any',
    tagIds: [...(q.tagIds ?? [])],
    quick: (q.quick ?? []).filter((c) => (QUICK_CHIPS as readonly string[]).includes(c)),
    assigneeIds: [...(q.assigneeIds ?? [])],
    ...(q.waitingForApproval ? { waitingForApproval: true } : {}),
    ...(q.fields && Object.keys(q.fields).length ? { fields: { ...q.fields } } : {}),
  };
}

/** J4 "Save filter" is enabled when any filter, sort or group differs from the default. */
export function boardDiffersFromDefault(f: BoardFilters): boolean {
  return Object.keys(boardToQuery(f)).length > 0;
}

// ---------- My Tasks ----------

export const DEFAULT_MY_TASKS: MyTasksOptions = {
  show: 'mine',
  group: 'due',
  sort: 'due',
  showCompleted: false,
  projectIds: [],
  personIds: [],
};

/**
 * My Tasks view → stored query. "Created by me" is `creatorIds: [me]`. "Not created by me" (KD-76)
 * is `mine: true`, a key the rules already allow and My Tasks did not use: app versions that don't
 * know it show all of my tasks. The picked people (KD-90) are `assigneeIds`: who created the task or
 * is assigned too. App versions before KD-90 leave the picked projects and people out, and those
 * before KD-91 slice 4 show my tasks for "Waiting for my approval".
 */
export function myTasksToQuery(o: MyTasksOptions, me: string): StoredQuery {
  return compact<StoredQuery>({
    sort: o.sort === DEFAULT_MY_TASKS.sort ? undefined : o.sort,
    creatorIds: o.show === 'created' ? [me] : undefined,
    mine: o.show === 'not_created' || undefined,
    waitingForApproval: o.show === 'to_approve' || undefined,
    groupBy: o.group === 'project' ? 'project' : undefined,
    showCompleted: o.showCompleted || undefined,
    projectIds: [...o.projectIds],
    assigneeIds: [...o.personIds],
  });
}

function showOf(q: StoredQuery): MyTasksOptions['show'] {
  if (q.waitingForApproval) return 'to_approve';
  if (q.creatorIds?.length) return 'created';
  return q.mine ? 'not_created' : 'mine';
}

export function queryToMyTasks(q: StoredQuery): MyTasksOptions {
  return {
    show: showOf(q),
    group: q.groupBy === 'project' ? 'project' : 'due',
    sort: q.sort === 'priority' ? 'priority' : 'due',
    showCompleted: q.showCompleted === true,
    projectIds: [...(q.projectIds ?? [])],
    personIds: [...(q.assigneeIds ?? [])],
  };
}

// ---------- active, names ----------

function canonical(q: StoredQuery): string {
  const entries = Object.entries(compact(q))
    .map(([k, v]) => [k, Array.isArray(v) ? [...v].map(String).sort() : v] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(entries);
}

/** Is the saved query the one on screen (chip selected, check in the menu)? */
export function sameQuery(a: StoredQuery, b: StoredQuery): boolean {
  return canonical(a) === canonical(b);
}

/**
 * Is this saved project filter the one on screen? Compares what applying it gives, so a filter
 * saved with the former quick chips still shows as selected after they were folded (F-5h).
 */
export function savedBoardActive(saved: StoredQuery, current: StoredQuery): boolean {
  return sameQuery(boardToQuery(queryToBoard(saved)), current);
}

const NAME_MAX = 60;

/** Prefilled name for the save dialog, e.g. "High priority · Mine". */
export function boardSummary(
  f: BoardFilters,
  ctx: {
    me: string | null;
    tagName(id: string): string | null;
    personName(id: string): string;
    /** M4: names of fields for field sorts and groups. */
    fieldName?(id: string): string | null;
  },
): string {
  const parts: string[] = [];
  for (const chip of f.quick) parts.push(BS.chips[chip]);
  if (f.priorities.length === 1) {
    const p = f.priorities[0];
    parts.push(
      p === 'none'
        ? BS.savedFilters.noPriority
        : fmt(BS.card.priority, { priority: BS.priority[p as keyof typeof BS.priority] }),
    );
  } else if (f.priorities.length > 1) {
    parts.push(f.priorities.map((p) => BS.priority[p]).join(', '));
  }
  if (f.due !== 'any') parts.push(BS.filters.dueOptions[f.due]);
  const people = f.assigneeIds ?? [];
  if (people.length === 1 && people[0] === ctx.me) parts.push(BS.chips.mine);
  else if (people.length > 0) parts.push(people.map((id) => ctx.personName(id)).join(', '));
  for (const id of f.tagIds) {
    const name = ctx.tagName(id);
    if (name) parts.push(name);
  }
  if (f.waitingForApproval) parts.push(APS.waiting);
  const completion = doneFilterLabel(f.categories);
  if (completion) parts.push(completion);
  const sortField = fieldIdOf(f.sort);
  const groupField = fieldIdOf(f.group);
  if (sortField)
    parts.push(`${BS.savedFilters.sortedBy} ${ctx.fieldName?.(sortField) ?? ''}`.trim());
  else if (f.sort !== 'manual')
    parts.push(
      `${BS.savedFilters.sortedBy} ${BS.filters.sort[f.sort as keyof typeof BS.filters.sort]}`,
    );
  if (groupField) parts.push(ctx.fieldName?.(groupField) ?? '');
  else if (f.group !== DEFAULT_FILTERS.group)
    parts.push(BS.filters.groupLabel[f.group as keyof typeof BS.filters.groupLabel]);
  return clip(parts) || BS.savedFilters.defaultName;
}

export function myTasksSummary(
  o: MyTasksOptions,
  labels: Record<string, string>,
  names?: { project(id: string): string | null; person(id: string): string },
): string {
  const parts: string[] = [];
  if (o.show === 'created') parts.push(labels.created ?? '');
  if (o.show === 'not_created') parts.push(labels.notCreated ?? '');
  if (o.show === 'to_approve') parts.push(labels.toApprove ?? '');
  if (names) {
    parts.push(o.projectIds.flatMap((id) => names.project(id) ?? []).join(', '));
    parts.push(o.personIds.map((id) => names.person(id)).join(', '));
  }
  if (o.group === 'project') parts.push(labels.byProject ?? '');
  if (o.sort === 'priority') parts.push(`${BS.savedFilters.sortedBy} ${labels.priority ?? ''}`);
  if (o.showCompleted) parts.push(labels.showCompleted ?? '');
  return clip(parts.filter(Boolean)) || BS.savedFilters.defaultName;
}

function clip(parts: string[]): string {
  const joined = parts.join(' · ');
  return joined.length <= NAME_MAX ? joined : `${joined.slice(0, NAME_MAX - 1).trimEnd()}…`;
}

/** Error line for a save or rename that the shared contract refused. */
export function nameError(error: unknown, name: string): string | null {
  if (error instanceof ContractError && error.field === 'name' && error.code === 'invalid')
    return fmt(BS.savedFilters.duplicate, { name: name.replace(/\s+/g, ' ').trim() });
  if (error instanceof ContractError) return null;
  throw error;
}
