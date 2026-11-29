import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import { DEFAULT_OPTIONS, type MyTasksOptions } from '../domain/sections';

/** My Tasks view options, per device (ux-spec E11: not synced). */
type State = MyTasksOptions & {
  set(patch: Partial<MyTasksOptions>): void;
  reset(): void;
};

export const useMyTasksOptions = create<State>()(
  persist(
    (set) => ({
      ...DEFAULT_OPTIONS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_OPTIONS),
    }),
    {
      name: 'karyavali.my-tasks-options',
      storage: persistStorage,
      partialize: ({ show, group, sort, showCompleted }) => ({ show, group, sort, showCompleted }),
    },
  ),
);
