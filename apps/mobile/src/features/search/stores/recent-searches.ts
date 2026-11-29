import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/** Max entries in RECENT (ux-spec X1). */
export const MAX_RECENT = 8;

export type RecentEntry =
  | { kind: 'query'; text: string }
  | { kind: 'task'; projectId: string; taskId: string; title: string };

type State = {
  recent: RecentEntry[];
  addQuery(text: string): void;
  addTask(entry: { projectId: string; taskId: string; title: string }): void;
  clear(): void;
};

const same = (a: RecentEntry, b: RecentEntry) =>
  a.kind === 'query' && b.kind === 'query'
    ? a.text.toLowerCase() === b.text.toLowerCase()
    : a.kind === 'task' &&
      b.kind === 'task' &&
      a.projectId === b.projectId &&
      a.taskId === b.taskId;

/** Newest first, deduplicated, capped at 8. */
export function pushRecent(list: readonly RecentEntry[], entry: RecentEntry): RecentEntry[] {
  return [entry, ...list.filter((e) => !same(e, entry))].slice(0, MAX_RECENT);
}

/** Recent queries and opened tasks, on this device only (ux-spec E11). */
export const useRecentSearches = create<State>()(
  persist(
    (set) => ({
      recent: [],
      addQuery: (text) => {
        const t = text.trim();
        if (t) set((s) => ({ recent: pushRecent(s.recent, { kind: 'query', text: t }) }));
      },
      addTask: (e) => set((s) => ({ recent: pushRecent(s.recent, { kind: 'task', ...e }) })),
      clear: () => set({ recent: [] }),
    }),
    {
      name: 'karyavali.recent-searches',
      storage: persistStorage,
      partialize: (s) => ({ recent: s.recent }),
    },
  ),
);
