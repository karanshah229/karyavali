import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import type { HistoryEvent } from '../domain/history-sentences';

/**
 * Changes this phone made to a task that the server has not acknowledged yet (ux-spec F8, E6).
 * History shows them under "Waiting to sync" without a time (server time only, decision #11).
 * Entries are dropped when the task's pending writes clear; the server's audit entries replace
 * them. Persisted, because Firestore keeps the pending writes across restarts too.
 */
export type LocalChange = Pick<HistoryEvent, 'type' | 'field' | 'old' | 'new' | 'meta'> & {
  id: string;
};

type LocalChangesState = {
  byTask: Record<string, LocalChange[]>;
  record(taskKey: string, change: Omit<LocalChange, 'id'>): void;
  /** One change on each of many tasks (a bulk change): stored once, not once per task. */
  recordMany(changes: Readonly<Record<string, readonly Omit<LocalChange, 'id'>[]>>): void;
  clear(taskKey: string): void;
  clearMany(taskKeys: readonly string[]): void;
  reset(): void;
};

let seq = 0;

export const useLocalChanges = create<LocalChangesState>()(
  persist(
    (set) => ({
      byTask: {},
      record: (taskKey, change) =>
        set((s) => ({
          byTask: {
            ...s.byTask,
            [taskKey]: [
              ...(s.byTask[taskKey] ?? []),
              { ...change, id: `local-${Date.now()}-${seq++}` },
            ],
          },
        })),
      recordMany: (changes) =>
        set((s) => {
          const byTask = { ...s.byTask };
          for (const [key, list] of Object.entries(changes))
            byTask[key] = [
              ...(byTask[key] ?? []),
              ...list.map((change) => ({ ...change, id: `local-${Date.now()}-${seq++}` })),
            ];
          return { byTask };
        }),
      clear: (taskKey) =>
        set((s) => {
          if (!s.byTask[taskKey]) return s;
          const { [taskKey]: _removed, ...rest } = s.byTask;
          return { byTask: rest };
        }),
      clearMany: (taskKeys) =>
        set((s) => {
          const byTask = { ...s.byTask };
          for (const key of taskKeys) delete byTask[key];
          return { byTask };
        }),
      reset: () => set({ byTask: {} }),
    }),
    { name: 'karyavali.local-history', storage: persistStorage },
  ),
);

/** Key of a task across projects. */
export const taskKey = (projectId: string, taskId: string) => `${projectId}/${taskId}`;

const EMPTY: LocalChange[] = [];

export function useTaskLocalChanges(projectId: string, taskId: string): LocalChange[] {
  return useLocalChanges((s) => s.byTask[taskKey(projectId, taskId)] ?? EMPTY);
}

/** Local changes as History events by the viewer, newest first, with no time. */
export function localChangesToEvents(
  changes: readonly LocalChange[],
  viewerId: string | null,
): HistoryEvent[] {
  return [...changes].reverse().map((c) => ({
    ...c,
    atMs: null,
    actorId: viewerId,
    actorKind: 'user' as const,
  }));
}
