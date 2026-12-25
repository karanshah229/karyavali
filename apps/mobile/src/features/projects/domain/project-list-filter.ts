/**
 * J1 Projects list search, filters and sort (F-5k, D12/D13; ux-spec J1). Pure, unit-tested
 * (project-list-filter.test.ts). Saved views use scope `projects` (packages/shared savedFilters).
 *
 * Filters use only what the list already has: the project's members and the open tasks on this
 * phone (search corpus). Within a section, every chosen value is OR; sections are AND.
 */
import type { ProjectKindFilter, SavedFilterQuery } from '@karyavali/shared';

import { dayOffset, isDueToday, isOverdue, taskDueHasTime, taskDueMs } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { foldText } from '@/features/tasks/domain/text';

import { PLS } from '../list-strings';

export const PROJECT_LIST_SORTS = ['default', 'name', 'updated'] as const;
export type ProjectListSort = (typeof PROJECT_LIST_SORTS)[number];
export const PROJECT_KINDS: readonly ProjectKindFilter[] = ['shared', 'solo'];
export const PROJECT_DUE = ['overdue', 'today', 'this_week'] as const;
export type ProjectDue = (typeof PROJECT_DUE)[number];

export type ProjectListOptions = {
  kinds: ProjectKindFilter[];
  due: ProjectDue[];
  mine: boolean;
  sort: ProjectListSort;
};

export const DEFAULT_PROJECT_LIST: ProjectListOptions = {
  kinds: [],
  due: [],
  mine: false,
  sort: 'default',
};

/** Filters on (badge count). Sort is not a filter. */
export function countProjectListFilters(o: ProjectListOptions): number {
  return o.kinds.length + o.due.length + (o.mine ? 1 : 0);
}

export function projectListDiffersFromDefault(o: ProjectListOptions): boolean {
  return countProjectListFilters(o) > 0 || o.sort !== 'default';
}

/** The stored query (defaults left out, lists in a fixed order so equal views compare equal). */
export function projectListToQuery(o: ProjectListOptions): SavedFilterQuery {
  const q: SavedFilterQuery = {};
  const kinds = PROJECT_KINDS.filter((k) => o.kinds.includes(k));
  const due = PROJECT_DUE.filter((d) => o.due.includes(d));
  if (kinds.length) q.projectKinds = kinds;
  if (due.length) q.due = due;
  if (o.mine) q.mine = true;
  if (o.sort !== 'default') q.sort = o.sort;
  return q;
}

export function queryToProjectList(q: SavedFilterQuery): ProjectListOptions {
  const sort = PROJECT_LIST_SORTS.find((s) => s === q.sort) ?? 'default';
  return {
    kinds: PROJECT_KINDS.filter((k) => (q.projectKinds ?? []).includes(k)),
    due: PROJECT_DUE.filter((d) => (q.due ?? []).includes(d)),
    mine: q.mine === true,
    sort,
  };
}

/** Is this saved view the one on screen? */
export function projectListActive(saved: SavedFilterQuery, current: ProjectListOptions): boolean {
  return (
    JSON.stringify(projectListToQuery(queryToProjectList(saved))) ===
    JSON.stringify(projectListToQuery(current))
  );
}

/** Prefilled name for "Save filter", e.g. "Shared · Has overdue tasks". */
export function projectListSummary(o: ProjectListOptions): string {
  const parts: string[] = [
    ...PROJECT_KINDS.filter((k) => o.kinds.includes(k)).map((k) => PLS.kinds[k]),
    ...PROJECT_DUE.filter((d) => o.due.includes(d)).map((d) => PLS.due[d]),
    ...(o.mine ? [PLS.mine] : []),
    ...(o.sort !== 'default' ? [`${PLS.sortedBy} ${PLS.sorts[o.sort]}`] : []),
  ];
  const joined = parts.join(' · ');
  if (!joined) return PLS.defaultName;
  return joined.length <= 60 ? joined : `${joined.slice(0, 59).trimEnd()}…`;
}

type ProjectTaskFacts = { overdue: boolean; today: boolean; week: boolean; mine: boolean };

/** Per project: does it have open tasks overdue / due today / due this week / for me? */
export function projectTaskFacts(
  tasks: readonly TaskDoc[],
  me: string | null,
  nowMs: number,
): Map<string, ProjectTaskFacts> {
  const out = new Map<string, ProjectTaskFacts>();
  for (const t of tasks) {
    if (t.archived || t.statusCategory === 'done') continue;
    const f = out.get(t.projectId) ?? { overdue: false, today: false, week: false, mine: false };
    const due = taskDueMs(t);
    if (isOverdue(due, taskDueHasTime(t), nowMs)) f.overdue = true;
    if (isDueToday(due, nowMs)) f.today = true;
    if (due != null && dayOffset(due, nowMs) >= 0 && dayOffset(due, nowMs) <= 6) f.week = true;
    if (me && t.assigneeIds.includes(me)) f.mine = true;
    out.set(t.projectId, f);
  }
  return out;
}

const DUE_FACT: Record<ProjectDue, keyof ProjectTaskFacts> = {
  overdue: 'overdue',
  today: 'today',
  this_week: 'week',
};

const NONE: ReadonlySet<string> = new Set();

/** Does the project match the search text (name, case- and accent-insensitive) and filters? */
export function matchesProjectList(
  p: ProjectDoc,
  o: ProjectListOptions,
  search: string,
  facts: ReadonlyMap<string, ProjectTaskFacts>,
  /** Projects I only have tasks in (KD-79): somebody else's, so always "Shared". */
  sharedIds: ReadonlySet<string> = NONE,
): boolean {
  const q = foldText(search.trim());
  if (q && !foldText(p.name).includes(q)) return false;
  if (o.kinds.length) {
    const kind: ProjectKindFilter =
      sharedIds.has(p.id) || p.memberIds.length >= 2 ? 'shared' : 'solo';
    if (!o.kinds.includes(kind)) return false;
  }
  const f = facts.get(p.id);
  if (o.due.length && !o.due.some((d) => f?.[DUE_FACT[d]])) return false;
  if (o.mine && !f?.mine) return false;
  return true;
}

/**
 * Sort: `default` keeps the given order (Personal first, then most recent activity); `name` is
 * A–Z; `updated` is most recently updated first, Personal not lifted.
 */
export function sortProjectList(list: readonly ProjectDoc[], sort: ProjectListSort): ProjectDoc[] {
  if (sort === 'name')
    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
  if (sort === 'updated')
    return [...list].sort(
      (a, b) => (millis(b.updatedAt) ?? -Infinity) - (millis(a.updatedAt) ?? -Infinity),
    );
  return [...list];
}
