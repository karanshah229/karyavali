import { onSnapshot } from '@react-native-firebase/firestore';
import * as React from 'react';

import type { Task, TimestampLike } from '@karyavali/shared';

import { toTaskDoc } from './mappers';

import type { TaskDoc } from './types';

/**
 * Shared, incremental task listeners for on-device Search (X1) and the Projects list counts.
 *
 * One pair of listeners (live + archived tasks) per project, shared by every consumer and changed
 * one project at a time. Before this, each consumer kept its own set and rebuilt ALL of them
 * whenever the project list changed (e.g. right after creating a project): with many projects
 * that meant tearing down and re-attaching hundreds of listeners at once, which kept Firestore's
 * local store busy for long enough that the new project's own screen stayed on its skeleton.
 */

export type QueryFactory = (projectId: string, scope: 'board' | 'archived') => unknown;

type Entry = { unsubs: (() => void)[]; board: TaskDoc[]; archived: TaskDoc[] };

const entries = new Map<string, Entry>();
const subscribers = new Set<() => void>();
let version = 0;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let consumers = 0;
const wanted = new Map<number, string[]>();
let nextConsumerId = 1;

/** Batches change notifications (many snapshots arrive together at start-up). */
function notify() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    version += 1;
    for (const fn of subscribers) fn();
  }, 50);
}

function attach(projectId: string, makeQuery: QueryFactory) {
  const entry: Entry = { unsubs: [], board: [], archived: [] };
  entries.set(projectId, entry);
  for (const scope of ['board', 'archived'] as const) {
    entry.unsubs.push(
      onSnapshot(
        makeQuery(projectId, scope) as never,
        (snap: {
          docs: {
            id: string;
            data(): unknown;
            metadata: { hasPendingWrites: boolean; fromCache: boolean };
          }[];
        }) => {
          entry[scope] = snap.docs.map((d) =>
            toTaskDoc(projectId, d.id, d.data() as Partial<Task<TimestampLike>>, {
              pending: d.metadata.hasPendingWrites,
              fromCache: d.metadata.fromCache,
            }),
          );
          notify();
        },
        () => undefined,
      ),
    );
  }
}

function detach(projectId: string) {
  const entry = entries.get(projectId);
  if (!entry) return;
  entry.unsubs.forEach((u) => u());
  entries.delete(projectId);
  notify();
}

/** Brings the listener set in line with the union of every consumer's project ids. */
function reconcile(makeQuery: QueryFactory) {
  const all = new Set<string>();
  for (const ids of wanted.values()) ids.forEach((id) => all.add(id));
  for (const id of [...entries.keys()]) if (!all.has(id)) detach(id);
  for (const id of all) if (!entries.has(id)) attach(id, makeQuery);
}

/** Registers a consumer; returns update / release functions. Exported for tests. */
export function registerCorpusConsumer(makeQuery: QueryFactory) {
  const id = nextConsumerId++;
  consumers += 1;
  return {
    update(projectIds: string[]) {
      wanted.set(id, projectIds);
      reconcile(makeQuery);
    },
    release() {
      wanted.delete(id);
      consumers -= 1;
      reconcile(makeQuery);
    },
  };
}

/** All cached tasks of the given projects (live and archived). */
export function corpusTasks(projectIds: readonly string[]): TaskDoc[] {
  const out: TaskDoc[] = [];
  for (const id of projectIds) {
    const e = entries.get(id);
    if (e) out.push(...e.board, ...e.archived);
  }
  return out;
}

/** Number of active listeners (tests / diagnostics). */
export function corpusListenerCount(): number {
  let n = 0;
  for (const e of entries.values()) n += e.unsubs.length;
  return n;
}

export function corpusConsumerCount(): number {
  return consumers;
}

function subscribe(fn: () => void) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

/** Hook: keeps listeners for `projectIds` alive while mounted and returns their tasks. `makeQuery` must be stable. */
export function useCorpusTasks(projectIds: readonly string[], makeQuery: QueryFactory): TaskDoc[] {
  const key = projectIds.join('|');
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
    consumer.current?.update(key ? key.split('|') : []);
  }, [key]);

  const v = React.useSyncExternalStore(subscribe, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return React.useMemo(() => corpusTasks(key ? key.split('|') : []), [v, key]);
}
