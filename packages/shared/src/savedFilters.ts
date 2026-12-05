/**
 * Saved filters (H4; ux-spec 12.14; data-model E33). Personal docs at
 * `people/{pid}/savedFilters/{id}`, each belonging to one place: a project
 * or My Tasks. Max 10 per place and unique names per place are enforced here
 * (the app checks before writing); the rules validate the shape.
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import type { Priority, StatusCategory } from './types';
import { ContractError } from './validation';

export const SAVED_FILTER_LIMIT = 10;
export const SAVED_FILTER_NAME_MAX = 60;

export type SavedFilterScope = 'project' | 'my_tasks';
export type DueFilter = 'overdue' | 'today' | 'this_week' | 'no_date';

/** Everything J4 (and its My Tasks variant) can set. Absent = the default. */
export interface SavedFilterQuery {
  sort?: string | null;
  group?: string | null;
  statusTypes?: StatusCategory[];
  priorities?: (Priority | 'none')[];
  due?: DueFilter[];
  tagIds?: string[];
  assigneeIds?: string[];
  creatorIds?: string[];
  mine?: boolean;
  blockedOnly?: boolean;
  /** My Tasks only. */
  projectIds?: string[];
}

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

function cleanQuery(q: SavedFilterQuery, scope: SavedFilterScope): SavedFilterQuery {
  const out: SavedFilterQuery = {};
  for (const [k, v] of Object.entries(q) as [keyof SavedFilterQuery, unknown][]) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (v === false) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  if (scope === 'my_tasks') {
    delete out.tagIds;
    delete out.group;
  } else delete out.projectIds;
  return out;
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
