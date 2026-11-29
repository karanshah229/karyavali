import {
  onSnapshot,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QueryDocumentSnapshot,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import type { DocState, ListState, SyncMeta } from './types';

/**
 * Live Firestore listeners with metadata changes on, so a local write shows as pending at once
 * and flips to synced when the server acknowledges it (ux-spec F8). Firestore serves the cache
 * first (offline-first); the hooks never show a spinner after the first answer.
 *
 * State is stored with the key it belongs to, so switching keys shows "loading" immediately
 * without a setState inside the effect.
 */

const LIST_LOADING: ListState<never> = { data: [], loading: true, error: null };
const DOC_LOADING: DocState<never> = { data: null, loading: true, missing: false, error: null };

function codeOf(error: unknown): string {
  return (error as { code?: string }).code ?? 'unknown';
}

function metaOf(snap: { metadata: { hasPendingWrites: boolean; fromCache: boolean } }): SyncMeta {
  return { pending: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache };
}

/**
 * Subscribes to a query while `key` is non-null. `key` identifies the query (re-subscribes when it
 * changes); `build` creates it. `map` turns each document into a view model (null drops it).
 */
export function useLiveQuery<T>(
  key: string | null,
  build: () => Query<DocumentData>,
  map: (doc: QueryDocumentSnapshot<DocumentData>, meta: SyncMeta) => T | null,
): ListState<T> {
  const [state, setState] = React.useState<{ key: string | null; value: ListState<T> }>({
    key: null,
    value: LIST_LOADING,
  });
  const makeQuery = React.useEffectEvent(build);
  const mapDoc = React.useEffectEvent(map);

  React.useEffect(() => {
    if (!key) return;
    return onSnapshot(
      makeQuery(),
      { includeMetadataChanges: true },
      (snap) => {
        const data: T[] = [];
        for (const d of snap.docs) {
          const item = mapDoc(d, metaOf(d));
          if (item !== null) data.push(item);
        }
        setState({ key, value: { data, loading: false, error: null } });
      },
      (error) =>
        setState((s) => ({
          key,
          value: {
            data: s.key === key ? s.value.data : [],
            loading: false,
            error: codeOf(error),
          },
        })),
    );
  }, [key]);

  return key && state.key === key ? state.value : LIST_LOADING;
}

/** Subscribes to one document while `key` is non-null. */
export function useLiveDoc<T>(
  key: string | null,
  build: () => DocumentReference<DocumentData>,
  map: (doc: DocumentSnapshot<DocumentData>, meta: SyncMeta) => T | null,
): DocState<T> {
  const [state, setState] = React.useState<{ key: string | null; value: DocState<T> }>({
    key: null,
    value: DOC_LOADING,
  });
  const makeRef = React.useEffectEvent(build);
  const mapDoc = React.useEffectEvent(map);

  React.useEffect(() => {
    if (!key) return;
    return onSnapshot(
      makeRef(),
      { includeMetadataChanges: true },
      (snap) => {
        const exists = typeof snap.exists === 'function' ? snap.exists() : Boolean(snap.exists);
        const data = exists ? mapDoc(snap, metaOf(snap)) : null;
        // Not in the cache yet: wait for the server before calling it missing.
        if (data === null && snap.metadata.fromCache) return;
        setState({ key, value: { data, loading: false, missing: data === null, error: null } });
      },
      (error) =>
        setState({
          key,
          value: { data: null, loading: false, missing: true, error: codeOf(error) },
        }),
    );
  }, [key]);

  return key && state.key === key ? state.value : DOC_LOADING;
}
