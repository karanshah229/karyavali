import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/** Tasks opened most recently (T12 "RECENT", last 5 shown), on this device only. */
export const MAX_RECENT_TASKS = 10;

export type RecentTask = { projectId: string; taskId: string };

type State = { recent: RecentTask[]; open(entry: RecentTask): void };

export function pushRecentTask(list: readonly RecentTask[], entry: RecentTask): RecentTask[] {
  return [
    entry,
    ...list.filter((e) => !(e.projectId === entry.projectId && e.taskId === entry.taskId)),
  ].slice(0, MAX_RECENT_TASKS);
}

export const useRecentTasks = create<State>()(
  persist(
    (set) => ({
      recent: [],
      open: (entry) => set((s) => ({ recent: pushRecentTask(s.recent, entry) })),
    }),
    { name: 'karyavali.recent-tasks', storage: persistStorage },
  ),
);
