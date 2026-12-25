import { create } from 'zustand';

import type { AuthStatus } from '@/stores/auth';

/** The splash never stays longer than this once the session is known, whatever else is slow. */
export const SPLASH_LIMIT_MS = 3000;

/**
 * KD-82: the first screen of the signed-in app is the right one (the last tab, a link's page, or
 * first-time setup). Until then the splash stays, so nobody sees one screen and then another.
 */
export const useLaunch = create<{ firstScreenReady: boolean; setFirstScreenReady(): void }>()(
  (set) => ({
    firstScreenReady: false,
    setFirstScreenReady: () => set({ firstScreenReady: true }),
  }),
);

/** Whether the splash can go: at once for the sign-in screens, else with the first screen ready. */
export function canHideSplash(status: AuthStatus, firstScreenReady: boolean): boolean {
  if (status === 'loading') return false;
  return status !== 'ready' || firstScreenReady;
}
