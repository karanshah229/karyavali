import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import { afterFinish, afterSignUp, EMPTY_INTRO, type IntroMemory } from '../domain/intro';

type IntroState = IntroMemory & {
  markNewSignUp(pid: string): void;
  finish(pid: string | null | undefined): void;
};

/**
 * O6 intro memory on this phone (key `karyavali.intro`). Kept on sign-out so a person who signs
 * back in does not see it again.
 */
export const useIntroStore = create<IntroState>()(
  persist(
    (set, get) => ({
      ...EMPTY_INTRO,
      markNewSignUp: (pid) => set(afterSignUp(get(), pid)),
      finish: (pid) => set(afterFinish(get(), pid)),
    }),
    {
      name: 'karyavali.intro',
      storage: persistStorage,
      partialize: ({ pendingFor, seen }) => ({ pendingFor, seen }),
    },
  ),
);

/** Resolves once the stored intro memory has been read. */
export function whenIntroHydrated(): Promise<void> {
  if (useIntroStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useIntroStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
