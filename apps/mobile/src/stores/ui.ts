import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { ShellTab } from '@/features/session/home-route';
import { persistStorage } from '@/lib/persist';

/** Device-local UI memory (ux-spec E11: not synced). */
type UiState = {
  /** Last tab the user was on; reopened on the next launch (ux-spec S1). */
  lastTab: ShellTab | null;
  setLastTab(tab: ShellTab): void;
  reset(): void;
};

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      lastTab: null,
      setLastTab: (lastTab) => set({ lastTab }),
      reset: () => set({ lastTab: null }),
    }),
    { name: 'karyavali.ui', storage: persistStorage },
  ),
);

/** Resolves once the persisted UI state has been read from storage. */
export function whenUiHydrated(): Promise<void> {
  if (useUiStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useUiStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
