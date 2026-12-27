import * as React from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { NO_PICKS, type Picks } from '@/features/tasks/domain/project-people';
import { persistStorage } from '@/lib/persist';

import { DEFAULT_OPTIONS, type MyTasksOptions } from '../domain/sections';

type BaseOptions = Omit<MyTasksOptions, keyof Picks>;

const { projectIds: _projects, personIds: _people, ...DEFAULT_BASE } = DEFAULT_OPTIONS;

/** My Tasks view options, per device (ux-spec E11: not synced). */
type State = BaseOptions & {
  /** F-4a: collapsed sections ('overdue', 'no-date') per signed-in person, on this phone. */
  collapsed: Record<string, readonly string[]>;
  /** KD-90: picked projects and people, per signed-in person (another account has others). */
  picks: Record<string, Picks>;
  set(pid: string, patch: Partial<MyTasksOptions>): void;
  /** Back to the default filters and sort; collapsed sections stay. */
  reset(pid: string): void;
  toggleSection(pid: string, key: string): void;
};

export const useMyTasksOptions = create<State>()(
  persist(
    (set) => ({
      ...DEFAULT_BASE,
      collapsed: {},
      picks: {},
      set: (pid, { projectIds, personIds, ...base }) =>
        set((s) => {
          const mine = s.picks[pid] ?? NO_PICKS;
          const next = {
            projectIds: projectIds ?? mine.projectIds,
            personIds: personIds ?? mine.personIds,
          };
          return { ...base, picks: { ...s.picks, [pid]: next } };
        }),
      reset: (pid) => set((s) => ({ ...DEFAULT_BASE, picks: { ...s.picks, [pid]: NO_PICKS } })),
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
      partialize: ({ show, group, sort, showCompleted, collapsed, picks }) => ({
        show,
        group,
        sort,
        showCompleted,
        collapsed,
        picks,
      }),
    },
  ),
);

/** The options as one signed-in person has them. */
export function useMyTasksView(pid: string | null): MyTasksOptions {
  const { show, group, sort, showCompleted, picks } = useMyTasksOptions();
  const { projectIds, personIds } = picks[pid ?? ''] ?? NO_PICKS;
  return React.useMemo(
    () => ({ show, group, sort, showCompleted, projectIds, personIds }),
    [show, group, sort, showCompleted, projectIds, personIds],
  );
}
