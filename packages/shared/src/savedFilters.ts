/**
 * Saved filters (H4; ux-spec 12.14; data-model E33). Personal docs at
 * `people/{pid}/savedFilters/{id}`, each belonging to one place: a project
 * or My Tasks. Max 10 per place and unique names per place are enforced here
 * (the app checks before writing); the rules validate the shape.
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import { PRIORITIES, STATUS_CATEGORIES, type Priority, type StatusCategory } from './types';
import { ContractError } from './validation';
import type { FieldFilterCriterion } from './fields';

export const SAVED_FILTER_LIMIT = 10;
export const SAVED_FILTER_NAME_MAX = 60;

export type SavedFilterScope = 'project' | 'my_tasks';
export const SAVED_DUE_FILTERS = ['overdue', 'today', 'this_week', 'no_date'] as const;
export type DueFilter = (typeof SAVED_DUE_FILTERS)[number];
/** J3 quick chips ("Due soon", "Overdue", "High"). */
export const SAVED_QUICK_FILTERS = ['dueSoon', 'overdue', 'high'] as const;
export type QuickFilter = (typeof SAVED_QUICK_FILTERS)[number];

/**
 * Everything J4 (and its My Tasks variant) can set. Absent = the default.
 * firestore.rules accept only these keys, with these value shapes and the
 * list caps in SAVED_FILTER_LIST_MAX.
 */
export interface SavedFilterQuery {
  /** e.g. "dueAt:asc" (project) or "priority" (My Tasks). */
  sort?: string | null;
  /** Project board grouping (status, priority, due, tag, none). Project only. */
  group?: string | null;
  statusTypes?: StatusCategory[];
  priorities?: (Priority | 'none')[];
  due?: DueFilter[];
  /** Project only. */
  tagIds?: string[];
  assigneeIds?: string[];
  creatorIds?: string[];
  mine?: boolean;
  blockedOnly?: boolean;
  /** J3 quick chips. Project only. */
  quick?: QuickFilter[];
  /** My Tasks only. */
  projectIds?: string[];
  /** My Tasks grouping ("By project"; absent = by due date). My Tasks only. */
  groupBy?: 'project' | null;
  /** My Tasks "Show completed". My Tasks only. */
  showCompleted?: boolean;
  /**
   * M4 (E69): custom field filters, fieldId -> criterion (fields.ts
   * `FieldFilterCriterion`, `matchesFieldFilter`). Project only. Unknown
   * fields or options are ignored on apply.
   */
  fields?: Record<string, FieldFilterCriterion>;
}

/** Keys a stored query may have (the rules allow no others). */
export const SAVED_FILTER_QUERY_KEYS = [
  'sort',
  'group',
  'statusTypes',
  'priorities',
  'due',
  'tagIds',
  'assigneeIds',
  'creatorIds',
  'mine',
  'blockedOnly',
  'quick',
  'projectIds',
  'groupBy',
  'showCompleted',
  'fields',
] as const satisfies readonly (keyof SavedFilterQuery)[];

/** Max items in the id lists of a query (tagIds, assigneeIds, creatorIds, projectIds). */
export const SAVED_FILTER_LIST_MAX = 50;
/** Max length of `sort` and `group`. */
export const SAVED_FILTER_KEY_MAX = 40;

const PROJECT_ONLY: readonly (keyof SavedFilterQuery)[] = ['tagIds', 'group', 'quick', 'fields'];
const MY_TASKS_ONLY: readonly (keyof SavedFilterQuery)[] = [
  'projectIds',
  'groupBy',
  'showCompleted',
];

export interface SavedFilter<TS = unknown> {
  name: string;
  scope: SavedFilterScope;
  /** Set for scope `project`, null for My Tasks. */
  projectId: string | null;
  query: SavedFilterQuery;
  createdAt: TS;
  updatedAt: TS;
}

type Existing = Pick<SavedFilter, 'name' | 'scope' | 'projectId'> & { id?: string };

const samePlace = (f: Existing, scope: SavedFilterScope, projectId: string | null) =>
  f.scope === scope && (scope === 'my_tasks' || f.projectId === projectId);

function cleanName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim();
  if (!n) throw new ContractError('required', 'name');
  if (n.length > SAVED_FILTER_NAME_MAX) throw new ContractError('too_long', 'name');
  return n;
}

/** "You already have a filter called "{name}"." (case-insensitive, per place). */
export function savedFilterNameTaken(
  existing: readonly Existing[],
  scope: SavedFilterScope,
  projectId: string | null,
  name: string,
  exceptId?: string,
): boolean {
  const n = name.replace(/\s+/g, ' ').trim().toLowerCase();
  return existing.some(
    (f) => f.id !== exceptId && samePlace(f, scope, projectId) && f.name.trim().toLowerCase() === n,
  );
}

/** Can another filter be saved in this place? */
export function canSaveFilter(
  existing: readonly Existing[],
  scope: SavedFilterScope,
  projectId: string | null,
): boolean {
  return existing.filter((f) => samePlace(f, scope, projectId)).length < SAVED_FILTER_LIMIT;
}

const ENUMS: Partial<Record<keyof SavedFilterQuery, readonly string[]>> = {
  statusTypes: STATUS_CATEGORIES,
  priorities: [...PRIORITIES, 'none'],
  due: SAVED_DUE_FILTERS,
  quick: SAVED_QUICK_FILTERS,
};
const ID_LISTS: readonly (keyof SavedFilterQuery)[] = [
  'tagIds',
  'assigneeIds',
  'creatorIds',
  'projectIds',
];
const BOOLS: readonly (keyof SavedFilterQuery)[] = ['mine', 'blockedOnly', 'showCompleted'];

/** One value in its stored form, or undefined to leave it out (default or invalid). */
function cleanValue(k: keyof SavedFilterQuery, v: unknown): unknown {
  if (v === undefined || v === null || v === false) return undefined;
  if (BOOLS.includes(k)) return v === true ? true : undefined;
  if (k === 'groupBy') return v === 'project' ? v : undefined;
  if (k === 'sort' || k === 'group')
    return typeof v === 'string' && v && v.length <= SAVED_FILTER_KEY_MAX ? v : undefined;
  if (!Array.isArray(v)) return undefined;
  const allowed = ENUMS[k];
  const list = [
    ...new Set(
      v.filter((x): x is string =>
        allowed ? allowed.includes(x as string) : typeof x === 'string' && x.length > 0,
      ),
    ),
  ];
  if (ID_LISTS.includes(k) && list.length > SAVED_FILTER_LIST_MAX)
    throw new ContractError('too_many', k);
  return list.length ? list : undefined;
}

function cleanQuery(q: SavedFilterQuery, scope: SavedFilterScope): SavedFilterQuery {
  const out: Record<string, unknown> = {};
  const drop = scope === 'my_tasks' ? PROJECT_ONLY : MY_TASKS_ONLY;
  for (const k of SAVED_FILTER_QUERY_KEYS) {
    if (drop.includes(k)) continue;
    const v = cleanValue(k, q[k]);
    if (v !== undefined) out[k] = v;
  }
  // Every value was checked against its key's shape by cleanValue.
  const query: SavedFilterQuery = out;
  return query;
}

/** A new saved filter; throws ContractError('too_many') at the limit and ('invalid','name') on duplicates. */
export function buildSavedFilter<TS = ServerTimeMarker>(
  input: {
    name: string;
    scope: SavedFilterScope;
    projectId?: string | null;
    query: SavedFilterQuery;
    existing: readonly Existing[];
  },
  now?: TS,
): SavedFilter<TS> {
  const projectId = input.scope === 'project' ? (input.projectId ?? null) : null;
  if (input.scope === 'project' && !projectId) throw new ContractError('required', 'projectId');
  const name = cleanName(input.name);
  if (!canSaveFilter(input.existing, input.scope, projectId))
    throw new ContractError('too_many', 'savedFilters');
  if (savedFilterNameTaken(input.existing, input.scope, projectId, name))
    throw new ContractError('invalid', 'name');
  const t = serverTimeOr(now);
  return {
    name,
    scope: input.scope,
    projectId,
    query: cleanQuery(input.query, input.scope),
    createdAt: t,
    updatedAt: t,
  };
}

export function renameSavedFilter<TS = ServerTimeMarker>(
  filter: Existing & { id: string },
  name: string,
  existing: readonly Existing[],
  now?: TS,
): { name: string; updatedAt: TS } {
  const n = cleanName(name);
  if (savedFilterNameTaken(existing, filter.scope, filter.projectId, n, filter.id))
    throw new ContractError('invalid', 'name');
  return { name: n, updatedAt: serverTimeOr(now) };
}

/** "Update with current filters". */
export function updateSavedFilterQuery<TS = ServerTimeMarker>(
  filter: Pick<SavedFilter, 'scope'>,
  query: SavedFilterQuery,
  now?: TS,
): { query: SavedFilterQuery; updatedAt: TS } {
  return { query: cleanQuery(query, filter.scope), updatedAt: serverTimeOr(now) };
}

/** The saved filters of one place, in creation order (J3 chips, My Tasks menu). */
export function filtersForPlace<F extends Existing & { createdAtMs: number | null }>(
  all: readonly F[],
  scope: SavedFilterScope,
  projectId: string | null,
): F[] {
  return all
    .filter((f) => samePlace(f, scope, projectId))
    .sort(
      (a, b) =>
        (a.createdAtMs ?? Number.MAX_SAFE_INTEGER) - (b.createdAtMs ?? Number.MAX_SAFE_INTEGER),
    );
}
