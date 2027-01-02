import {
  onSnapshot,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QueryDocumentSnapshot,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import { isOnlineNow } from '@/hooks/use-network';

import type { DocState, ListState, SyncMeta } from './types';

/**
 * Live Firestore listeners with metadata changes on, so a local write shows as pending at once
 * and flips to synced when the server acknowledges it (ux-spec F8). Firestore serves the cache
 * first (offline-first); the hooks never show a spinner after the first answer.
 *
 * State is stored with the key it belongs to, so switching keys shows "loading" immediately
 * without a setState inside the effect.
 *
 * Retries: a Firestore listener that errors is dead for good. Right after creating something on
 * the phone (a new project) the server has not committed it yet, so the rules cannot read it
 * (`resource` is null, `get(project)` fails) and the first listen is denied even though the write
 * then succeeds. So an errored listener is re-attached with backoff; meanwhile the last data is
 * kept and the hook stays "loading" instead of reporting the document missing.
 */

const LIST_LOADING: ListState<never> = { data: [], loading: true, error: null };
const DOC_LOADING: DocState<never> = { data: null, loading: true, missing: false, error: null };

export const RETRY_BASE_MS = 300;
export const RETRY_MAX_MS = 2000;
/** Without any data yet, give up after this many retries (about 20 s) and report the error. */
export const MAX_RETRIES_WITHOUT_DATA = 12;
/**
 * A document listener with no answer yet (nothing at all, or only "not in the cache" while the
 * server stays silent: offline, or a busy phone) stops "loading" after this long and reports
 * `error: 'timeout'` (not missing). It stays attached, so a later answer still replaces it.
 */
export const FIRST_ANSWER_MS = 10_000;

/**
 * Delay before re-attaching an errored listener: 300 ms doubling, capped at 2 s. With data (for
 * example the project from the local write) it keeps retrying; without, it stops after
 * MAX_RETRIES_WITHOUT_DATA (null = give up).
 */
export function retryDelay(attempt: number, hasData: boolean): number | null {
  if (!hasData && attempt >= MAX_RETRIES_WITHOUT_DATA) return null;
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(attempt, 10));
}

function codeOf(error: unknown): string {
  return (error as { code?: string }).code ?? 'unknown';
}

function metaOf(snap: { metadata: { hasPendingWrites: boolean; fromCache: boolean } }): SyncMeta {
  return { pending: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache };
}

/** Nothing stored here, and the server has not said yet whether there is anything. */
export function isUnconfirmedEmpty(snap: {
  docs: readonly unknown[];
  metadata?: { fromCache: boolean };
}): boolean {
  return snap.docs.length === 0 && snap.metadata?.fromCache === true;
}

/** Attempt counter that belongs to one key (a new key starts again at 0). */
function useAttempt(key: string | null): [number, () => void] {
  const [attempt, setAttempt] = React.useState<{ key: string | null; n: number }>({
    key,
    n: 0,
  });
  const n = attempt.key === key ? attempt.n : 0;
  const next = React.useCallback(
    () => setAttempt((a) => ({ key, n: (a.key === key ? a.n : 0) + 1 })),
    [key],
  );
  return [n, next];
}

/**
 * One shared listener per query key (ref-counted). Every screen on the same key reads the same
 * state, so a screen opened later has the data at once instead of waiting for a listener of its
 * own: J3 takes its project from the Projects list this way (offline-sync stall, wave 2).
 * Keys identify the query and its mapping (each key is built in one place).
 */
type SharedQuery = {
  value: ListState<unknown>;
  refs: number;
  subs: Set<() => void>;
  build: () => Query<DocumentData>;
  map: (doc: QueryDocumentSnapshot<DocumentData>, meta: SyncMeta) => unknown;
  unsubscribe: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  attempt: number;
  hadData: boolean;
  /** The server has answered at least once: `value.answered`. */
  answered: boolean;
  /** Runs while a first "nothing in the cache" waits for the server (KD-66). */
  emptyTimer: ReturnType<typeof setTimeout> | undefined;
};

const sharedQueries = new Map<string, SharedQuery>();

function setShared(entry: SharedQuery, value: ListState<unknown>) {
  entry.value = value;
  for (const fn of entry.subs) fn();
}

/**
 * KD-66: when the server is slow to answer (a busy computer, a poor connection), Firestore hands
 * over what is stored here, which may be nothing. That is not "no tasks": the list is marked
 * unconfirmed until the server answers, for FIRST_ANSWER_MS at most. Offline there is nothing to
 * wait for.
 */
function holdEmpty(key: string, entry: SharedQuery) {
  if (entry.emptyTimer) return;
  const accept = () => {
    clearTimeout(entry.emptyTimer);
    entry.emptyTimer = undefined;
    if (sharedQueries.get(key) === entry && entry.value.unconfirmed)
      setShared(entry, { data: [], loading: false, error: null });
  };
  setShared(entry, { data: [], loading: false, error: null, unconfirmed: true });
  entry.emptyTimer = setTimeout(accept, FIRST_ANSWER_MS);
  void isOnlineNow().then((online) => {
    if (!online && entry.emptyTimer) accept();
  });
}

function attachShared(key: string, entry: SharedQuery) {
  entry.unsubscribe = onSnapshot(
    entry.build(),
    { includeMetadataChanges: true },
    (snap) => {
      const data: unknown[] = [];
      for (const d of snap.docs) {
        const item = entry.map(d, metaOf(d));
        if (item !== null) data.push(item);
      }
      entry.hadData = true;
      if (snap.metadata?.fromCache === false) entry.answered = true;
      if ((entry.value.loading || entry.value.unconfirmed) && isUnconfirmedEmpty(snap))
        return holdEmpty(key, entry);
      clearTimeout(entry.emptyTimer);
      entry.emptyTimer = undefined;
      setShared(entry, {
        data,
        loading: false,
        error: null,
        ...(entry.answered ? { answered: true } : {}),
        ...(snap.metadata?.fromCache ? { fromCache: true } : {}),
      });
    },
    (error) => {
      const attempt = entry.attempt;
      const delay = retryDelay(attempt, entry.hadData);
      // Logged in release too (logcat ReactNativeJS) so field failures can be diagnosed.
      console.warn(`[karyavali] listener ${key} failed (${codeOf(error)}), attempt ${attempt}`);
      entry.unsubscribe = null;
      if (delay !== null) {
        entry.timer = setTimeout(() => {
          entry.timer = undefined;
          entry.attempt += 1;
          if (entry.refs > 0) attachShared(key, entry);
        }, delay);
        return;
      }
      setShared(entry, { data: entry.value.data, loading: false, error: codeOf(error) });
    },
  );
}

function acquireShared(
  key: string,
  build: SharedQuery['build'],
  map: SharedQuery['map'],
): SharedQuery {
  let entry = sharedQueries.get(key);
  if (!entry) {
    entry = {
      value: LIST_LOADING,
      refs: 0,
      subs: new Set(),
      build,
      map,
      unsubscribe: null,
      timer: undefined,
      attempt: 0,
      hadData: false,
      answered: false,
      emptyTimer: undefined,
    };
    sharedQueries.set(key, entry);
    attachShared(key, entry);
  }
  entry.refs += 1;
  return entry;
}

function releaseShared(key: string, entry: SharedQuery) {
  entry.refs -= 1;
  if (entry.refs > 0) return;
  if (entry.timer) clearTimeout(entry.timer);
  clearTimeout(entry.emptyTimer);
  entry.unsubscribe?.();
  sharedQueries.delete(key);
}

/** Pull to refresh: list listeners that gave up, or wait for their next try, start again now. */
export function restartFailedQueries() {
  for (const [key, entry] of sharedQueries) {
    if (entry.unsubscribe) continue;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.attempt = 0;
    attachShared(key, entry);
  }
}

/**
 * Subscribes to a query while `key` is non-null. `key` identifies the query (re-subscribes when it
 * changes); `build` creates it. `map` turns each document into a view model (null drops it).
 * Screens on the same key share one listener (see SharedQuery).
 */
export function useLiveQuery<T>(
  key: string | null,
  build: () => Query<DocumentData>,
  map: (doc: QueryDocumentSnapshot<DocumentData>, meta: SyncMeta) => T | null,
): ListState<T> {
  // The latest build / map, read when the shared listener (re)attaches or maps a snapshot.
  const fns = React.useRef({ build, map });
  React.useLayoutEffect(() => {
    fns.current = { build, map };
  });
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!key) return () => undefined;
      const entry = acquireShared(
        key,
        () => fns.current.build(),
        (d, meta) => fns.current.map(d, meta),
      );
      entry.subs.add(onChange);
      onChange();
      return () => {
        entry.subs.delete(onChange);
        releaseShared(key, entry);
      };
    },
    [key],
  );
  const read = () => (key ? (sharedQueries.get(key)?.value ?? LIST_LOADING) : LIST_LOADING);
  return React.useSyncExternalStore(subscribe, read, read) as ListState<T>;
}

/** Subscribes to one document while `key` is non-null. */
export function useLiveDoc<T>(
  key: string | null,
  build: () => DocumentReference<DocumentData>,
  map: (doc: DocumentSnapshot<DocumentData>, meta: SyncMeta) => T | null,
  /**
   * `retry: false` (M2): report a denied/failed read as missing at once instead of re-attaching
   * for ~20 s. For documents that may simply be unreadable (the other task of a relation).
   */
  opts: { retry?: boolean } = {},
): DocState<T> {
  const retryOnError = opts.retry !== false;
  const [state, setState] = React.useState<{ key: string | null; value: DocState<T> }>({
    key: null,
    value: DOC_LOADING,
  });
  const [attempt, retry] = useAttempt(key);
  // Key whose listener has delivered at least one snapshot with data.
  const hadData = React.useRef<string | null>(null);
  const makeRef = React.useEffectEvent(build);
  const mapDoc = React.useEffectEvent(map);

  React.useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watchdog = setTimeout(() => {
      console.warn(`[karyavali] listener ${key} has no answer after ${FIRST_ANSWER_MS} ms`);
      setState((s) =>
        s.key === key
          ? s
          : { key, value: { data: null, loading: false, missing: false, error: 'timeout' } },
      );
    }, FIRST_ANSWER_MS);
    const unsubscribe = onSnapshot(
      makeRef(),
      { includeMetadataChanges: true },
      (snap) => {
        const exists = typeof snap.exists === 'function' ? snap.exists() : Boolean(snap.exists);
        const data = exists ? mapDoc(snap, metaOf(snap)) : null;
        // Not in the cache yet: wait for the server before calling it missing.
        if (data === null && snap.metadata.fromCache) return;
        clearTimeout(watchdog);
        if (data !== null) hadData.current = key;
        setState({ key, value: { data, loading: false, missing: data === null, error: null } });
      },
      (error) => {
        const delay = retryOnError ? retryDelay(attempt, hadData.current === key) : null;
        // Logged in release too (logcat ReactNativeJS) so field failures can be diagnosed.
        console.warn(`[karyavali] listener ${key} failed (${codeOf(error)}), attempt ${attempt}`);
        if (delay !== null) {
          // Keep what we had (e.g. the project from the local write) while re-attaching, but say
          // why (M2: access removed while a screen is open shows as `error` with the old data).
          if (hadData.current === key)
            setState((s) =>
              s.key === key && s.value.data && s.value.error !== codeOf(error)
                ? { key, value: { ...s.value, error: codeOf(error) } }
                : s,
            );
          timer = setTimeout(retry, delay);
          return;
        }
        clearTimeout(watchdog);
        setState((s) => ({
          key,
          value: {
            data: s.key === key ? s.value.data : null,
            loading: false,
            missing: !(s.key === key && s.value.data),
            error: codeOf(error),
          },
        }));
      },
    );
    return () => {
      if (timer) clearTimeout(timer);
      clearTimeout(watchdog);
      unsubscribe();
    };
  }, [key, attempt, retry, retryOnError]);

  return key && state.key === key ? state.value : DOC_LOADING;
}
