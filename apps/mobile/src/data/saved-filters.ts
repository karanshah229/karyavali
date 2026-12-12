import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from '@react-native-firebase/firestore';

import {
  buildSavedFilter,
  COL,
  filtersForPlace,
  moveSavedFilter,
  paths,
  SAVED_FILTER_SCOPES,
  renameSavedFilter,
  updateSavedFilterQuery,
  type SavedFilter,
  type SavedFilterQuery,
  type SavedFilterScope,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { millis } from './mappers';
import { newId } from './mutations';
import { useLiveQuery } from './subscribe';
import { commit } from './write';

import type { ListState, SyncMeta } from './types';

/**
 * Saved filters (ux-spec 12.14, data-model E33): personal docs at people/{pid}/savedFilters,
 * each for one place (a project, My Tasks or the Projects list). Live and offline-first like every hook here;
 * writes go through `commit()`. Limits and unique names come from shared `buildSavedFilter` /
 * `renameSavedFilter`, which throw `ContractError` ('too_many'; 'invalid' on `name` = duplicate).
 */

export type SavedFilterDoc = SyncMeta & {
  id: string;
  name: string;
  scope: SavedFilterScope;
  projectId: string | null;
  query: SavedFilterQuery;
  /** User order in the place (F-5d); null on filters saved before ordering. */
  order: number | null;
  createdAtMs: number | null;
};

export function toSavedFilterDoc(
  id: string,
  d: Partial<SavedFilter<TimestampLike>>,
  meta: SyncMeta,
): SavedFilterDoc | null {
  if (typeof d.name !== 'string' || !SAVED_FILTER_SCOPES.includes(d.scope as SavedFilterScope))
    return null;
  return {
    id,
    name: d.name,
    scope: d.scope as SavedFilterScope,
    projectId: d.projectId ?? null,
    query: d.query && typeof d.query === 'object' ? d.query : {},
    order: typeof d.order === 'number' ? d.order : null,
    // A local create has no server time yet: sort it last (newest).
    createdAtMs: millis(d.createdAt ?? null),
    ...meta,
  };
}

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const now = (): FieldValue => serverTimestamp();

/** All my saved filters (every place). */
export function useAllSavedFilters(): ListState<SavedFilterDoc> {
  const pid = useAuthStore((s) => s.pid);
  return useLiveQuery(
    pid ? `saved-filters:${pid}` : null,
    () => collection(db(), `${paths.person(pid as string)}/${COL.savedFilters}`),
    (d, meta) => toSavedFilterDoc(d.id, d.data() as Partial<SavedFilter<TimestampLike>>, meta),
  );
}

/** Saved filters of one place, in the user's order (F-5d; older unnumbered ones first). */
export function useSavedFilters(
  scope: SavedFilterScope,
  projectId: string | null = null,
): { all: SavedFilterDoc[]; place: SavedFilterDoc[]; loading: boolean } {
  const state = useAllSavedFilters();
  return {
    all: state.data,
    place: filtersForPlace(state.data, scope, scope === 'project' ? projectId : null),
    loading: state.loading,
  };
}

/** Saves a new filter; returns its id. Throws ContractError (limit, duplicate, empty name). */
export function createSavedFilter(input: {
  name: string;
  scope: SavedFilterScope;
  projectId?: string | null;
  query: SavedFilterQuery;
  existing: readonly SavedFilterDoc[];
}): string {
  const pid = requirePid();
  const data = buildSavedFilter<unknown>(input, now());
  const id = newId(`${paths.person(pid)}/${COL.savedFilters}`);
  commit(setDoc(doc(db(), paths.savedFilter(pid, id)), data as DocumentData), {
    label: 'Save filter',
  });
  return id;
}

/** "Rename". Throws ContractError on an empty or duplicate name. */
export function renameSavedFilterDoc(
  filter: SavedFilterDoc,
  name: string,
  existing: readonly SavedFilterDoc[],
): void {
  const pid = requirePid();
  const patch = renameSavedFilter<unknown>(filter, name, existing, now());
  commit(updateDoc(doc(db(), paths.savedFilter(pid, filter.id)), patch as DocumentData), {
    label: 'Rename filter',
  });
}

/** "Update with current filters". */
export function updateSavedFilterDoc(filter: SavedFilterDoc, query: SavedFilterQuery): void {
  const pid = requirePid();
  const patch = updateSavedFilterQuery<unknown>(filter, query, now());
  // The whole query is replaced (a merge would keep keys the new query no longer has).
  commit(updateDoc(doc(db(), paths.savedFilter(pid, filter.id)), patch as DocumentData), {
    label: 'Update filter',
  });
}

/** "Delete" (after the alert). */
export function deleteSavedFilter(filter: Pick<SavedFilterDoc, 'id'>): void {
  const pid = requirePid();
  commit(deleteDoc(doc(db(), paths.savedFilter(pid, filter.id))), { label: 'Delete filter' });
}

/**
 * "Move up" / "Move down" (F-5d). `place` is the place's filters in display order
 * (`useSavedFilters().place`). Numbers the place 0..n-1 in one batch (only changed docs).
 */
export function moveSavedFilterDoc(
  place: readonly SavedFilterDoc[],
  filter: Pick<SavedFilterDoc, 'id'>,
  direction: 'up' | 'down',
): void {
  const writes = moveSavedFilter(place, filter.id, direction);
  if (writes.length === 0) return;
  const pid = requirePid();
  const batch = writeBatch(db());
  const t = now();
  for (const w of writes)
    batch.update(doc(db(), paths.savedFilter(pid, w.id)), { order: w.order, updatedAt: t });
  commit(batch.commit(), { label: 'Move filter' });
}
