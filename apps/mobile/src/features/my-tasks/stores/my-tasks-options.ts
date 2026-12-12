import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import { DEFAULT_OPTIONS, type MyTasksOptions } from '../domain/sections';

/** My Tasks view options, per device (ux-spec E11: not synced). */
type State = MyTasksOptions & {
  /** F-4a: collapsed sections ('overdue', 'no-date') per signed-in person, on this phone. */
  collapsed: Record<string, readonly string[]>;
  set(patch: Partial<MyTasksOptions>): void;
  /** Back to the default filters and sort; collapsed sections stay. */
  reset(): void;
  toggleSection(pid: string, key: string): void;
};

export const useMyTasksOptions = create<State>()(
  persist(
    (set) => ({
      ...DEFAULT_OPTIONS,
      collapsed: {},
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_OPTIONS),
      toggleSection: (pid, key) =>
        set((s) => {
          const mine = s.collapsed[pid] ?? [];
          const next = mine.includes(key) ? mine.filter((k) => k !== key) : [...mine, key];
          return { collapsed: { ...s.collapsed, [pid]: next } };
        }),
    }),
    {
      name: 'karyavali.my-tasks-options',
      storage: persistStorage,
      partialize: ({ show, group, sort, showCompleted, collapsed }) => ({
        show,
        group,
        sort,
        showCompleted,
        collapsed,
      }),
    },
  ),
);
