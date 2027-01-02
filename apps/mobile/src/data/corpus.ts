import { onSnapshot } from '@react-native-firebase/firestore';
import * as React from 'react';

import type { Task, TimestampLike } from '@karyavali/shared';

import { isOnlineNow } from '@/hooks/use-network';

import { toTaskDoc } from './mappers';
import { FIRST_ANSWER_MS, isUnconfirmedEmpty } from './subscribe';

import type { TaskDoc } from './types';

/**
 * Shared, incremental task listeners for on-device Search (X1) and the Projects list counts.
 *
 * Up to two listeners (live and archived tasks) per project, shared by every consumer and changed
 * one project at a time. Each consumer asks only for what it shows: the Projects list needs live
 * tasks of open projects; Search needs both scopes of every project (offline-sync stall, wave 2:
 * a test account with 100+ projects had 2 listeners per project, archived ones included, from the
 * Projects list alone, and a project opened right after a cold start waited behind them). Before this, each consumer kept its own set and rebuilt ALL of them
 * whenever the project list changed (e.g. right after creating a project): with many projects
 * that meant tearing down and re-attaching hundreds of listeners at once, which kept Firestore's
 * local store busy for long enough that the new project's own screen stayed on its skeleton.
 */

export type QueryFactory = (projectId: string, scope: CorpusScope) => unknown;
/** `assigned` and `below`: projects I am not a member of (KD-79, `useSharedProjects`). */
export type CorpusScope = 'board' | 'archived' | 'assigned' | 'below';
/** Everything in a project of mine. */
export const ALL_SCOPES: readonly CorpusScope[] = ['board', 'archived'];

/** One listener: a project's live (board) or archived tasks. `loaded` after its first snapshot. */
type Entry = {
  unsub: () => void;
  tasks: TaskDoc[];
  loaded: boolean;
  /**
   * `tasks` can be counted: the server has answered, or there is no waiting for it. What is stored
   * here can be a part of them, for example only those in My Tasks.
   */
  known: boolean;
  /** The last answer came from what is stored here only (see `ListState.fromCache`). */
  fromCache: boolean;
  /** Runs while waiting for the server. */
  knownTimer: ReturnType<typeof setTimeout> | undefined;
};

/** Keyed `${scope}|${projectId}`. */
const entries = new Map<string, Entry>();
const subscribers = new Set<() => void>();
let version = 0;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let consumers = 0;
const wanted = new Map<number, string[]>();
let nextConsumerId = 1;

const entryKey = (scope: CorpusScope, projectId: string) => `${scope}|${projectId}`;

/** Batches change notifications (many snapshots arrive together at start-up). */
function notify() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    version += 1;
    for (const fn of subscribers) fn();
  }, 50);
}

/** What is stored here counts offline, and when the server stays silent (as in subscribe.ts). */
function waitForServer(entry: Entry) {
  if (entry.known || entry.knownTimer) return;
  const accept = () => {
    clearTimeout(entry.knownTimer);
    entry.knownTimer = undefined;
    entry.known = true;
    notify();
  };
  entry.knownTimer = setTimeout(accept, FIRST_ANSWER_MS);
  void isOnlineNow().then((online) => {
    if (!online && entry.knownTimer) accept();
  });
}

function stopWaiting(entry: Entry) {
  clearTimeout(entry.knownTimer);
  entry.knownTimer = undefined;
}

function attach(key: string, makeQuery: QueryFactory) {
  const [scope, projectId] = key.split('|') as [CorpusScope, string];
  const entry: Entry = {
    unsub: () => undefined,
    tasks: [],
    loaded: false,
    known: false,
    fromCache: false,
    knownTimer: undefined,
  };
  entries.set(key, entry);
  entry.unsub = onSnapshot(
    makeQuery(projectId, scope) as never,
    // Without this, a server answer equal to what is stored here is never told (`known`). Archived
    // tasks are not counted.
    { includeMetadataChanges: scope !== 'archived' },
    (snap: {
      docs: {
        id: string;
        data(): unknown;
        metadata: { hasPendingWrites: boolean; fromCache: boolean };
      }[];
      metadata?: { fromCache: boolean };
    }) => {
      entry.tasks = snap.docs.map((d) =>
        toTaskDoc(projectId, d.id, d.data() as Partial<Task<TimestampLike>>, {
          pending: d.metadata.hasPendingWrites,
          fromCache: d.metadata.fromCache,
        }),
      );
      // An empty answer from this phone alone is not "no tasks" yet (KD-66).
      entry.loaded ||= !isUnconfirmedEmpty(snap);
      entry.fromCache = snap.metadata?.fromCache === true;
      if (entry.fromCache) waitForServer(entry);
      else {
        entry.known = true;
        stopWaiting(entry);
      }
      notify();
    },
    // Not readable: how many there are stays unknown.
    () => stopWaiting(entry),
  );
}

function detach(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  stopWaiting(entry);
  entry.unsub();
  entries.delete(key);
  notify();
}

/** Brings the listener set in line with the union of every consumer's (scope, project) keys. */
function reconcile(makeQuery: QueryFactory) {
  const all = new Set<string>();
  for (const keys of wanted.values()) keys.forEach((k) => all.add(k));
  for (const k of [...entries.keys()]) if (!all.has(k)) detach(k);
  for (const k of all) if (!entries.has(k)) attach(k, makeQuery);
}

/** Registers a consumer; returns update / release functions. Exported for tests. */
export function registerCorpusConsumer(makeQuery: QueryFactory) {
  const id = nextConsumerId++;
  consumers += 1;
  return {
    /** The projects (and scopes: both by default) this consumer needs. */
    update(projectIds: string[], scopes: readonly CorpusScope[] = ALL_SCOPES) {
      wanted.set(
        id,
        projectIds.flatMap((p) => scopes.map((s) => entryKey(s, p))),
      );
      reconcile(makeQuery);
    },
    release() {
      wanted.delete(id);
      consumers -= 1;
      reconcile(makeQuery);
    },
  };
}

/** The cached tasks of the given projects in `scopes` (live and archived by default). */
export function corpusTasks(
  projectIds: readonly string[],
  scopes: readonly CorpusScope[] = ALL_SCOPES,
): TaskDoc[] {
  const out: TaskDoc[] = [];
  for (const id of projectIds) {
    for (const scope of scopes) {
      const e = entries.get(entryKey(scope, id));
      if (e) out.push(...e.tasks);
    }
  }
  return out;
}

/**
 * A project's live tasks if the corpus already has them (null otherwise), so J3 can show them
 * before its own board listener answers.
 */
export function corpusBoardTasks(projectId: string): TaskDoc[] | null {
  const e = entries.get(entryKey('board', projectId));
  return e?.loaded ? e.tasks : null;
}

/** Has this listener answered? */
export function corpusLoaded(projectId: string, scope: CorpusScope): boolean {
  return entries.get(entryKey(scope, projectId))?.loaded === true;
}

const OPEN_SCOPES: readonly CorpusScope[] = ['board', 'assigned', 'below'];

/** Are the open tasks of this project known, so that they can be counted? */
function openTasksKnown(projectId: string): boolean {
  const open = OPEN_SCOPES.flatMap((s) => entries.get(entryKey(s, projectId)) ?? []);
  return open.length > 0 && open.every((e) => e.known);
}

/** Can open tasks be missing for a moment? Archived ones don't tell when the server has answered. */
export function corpusFromCache(): boolean {
  return [...entries].some(([key, e]) => e.fromCache && !key.startsWith('archived|'));
}

/** Number of active listeners (tests / diagnostics). */
export function corpusListenerCount(): number {
  return entries.size;
}

export function corpusConsumerCount(): number {
  return consumers;
}

/** Subscribes to corpus changes (for hooks that read it directly). */
export function subscribeCorpus(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function corpusVersion(): number {
  return version;
}

/**
 * Hook: tells whether a project's open tasks are known. Until then a count of 0 only means "not
 * loaded yet". Starts no listeners of its own.
 */
export function useOpenTasksKnown(): (projectId: string) => boolean {
  const v = React.useSyncExternalStore(subscribeCorpus, corpusVersion);
  // A new function per change, so that what is computed with it is computed again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return React.useCallback((projectId: string) => openTasksKnown(projectId), [v]);
}

/**
 * Hook: keeps listeners for `projectIds` (in `scopes`, both by default) alive while mounted and
 * returns their tasks. `makeQuery` must be stable; `scopes` should be a constant.
 */
export function useCorpusTasks(
  projectIds: readonly string[],
  makeQuery: QueryFactory,
  scopes: readonly CorpusScope[] = ALL_SCOPES,
): TaskDoc[] {
  const key = projectIds.join('|');
  const scopeKey = scopes.join('|');
  const consumer = React.useRef<ReturnType<typeof registerCorpusConsumer> | null>(null);

  React.useEffect(() => {
    const c = registerCorpusConsumer(makeQuery);
    consumer.current = c;
    return () => {
      c.release();
      consumer.current = null;
    };
  }, [makeQuery]);

  React.useEffect(() => {
    consumer.current?.update(key ? key.split('|') : [], scopeKey.split('|') as CorpusScope[]);
  }, [key, scopeKey]);

  const v = React.useSyncExternalStore(subscribeCorpus, corpusVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return React.useMemo(() => corpusTasks(key ? key.split('|') : [], scopes), [v, key, scopeKey]);
}
