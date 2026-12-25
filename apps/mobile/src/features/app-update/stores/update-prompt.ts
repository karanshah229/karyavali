import { create } from 'zustand';

import { downloadCriticalUpdate } from '../data/updates';
import { mayAskAgain, mayCheck } from '../domain/update-prompt';

/**
 * State of the "Update ready" prompt. In memory only: opening the app again applies the update.
 *   none    → no critical update downloaded
 *   waiting → downloaded; shows once nothing is in progress
 *   shown   → the sheet is open
 *   later   → "Later"; waits again when the app comes back, an hour after it at the earliest
 */
type Phase = 'none' | 'waiting' | 'shown' | 'later';

type State = {
  phase: Phase;
  laterAt: number | null;
  lastCheckAt: number | null;
  /** App start: look for a critical update. */
  check(now: number): Promise<void>;
  /** The app came back from the background. */
  returned(now: number): Promise<void>;
  show(): void;
  later(now: number): void;
  /** The host went away with the sheet open (signed out, new language): ask again when it is back. */
  hidden(): void;
};

export const useUpdatePrompt = create<State>()((set, get) => ({
  phase: 'none',
  laterAt: null,
  lastCheckAt: null,
  check: async (now) => {
    const { phase, lastCheckAt } = get();
    if (phase !== 'none' || !mayCheck(lastCheckAt, now)) return;
    set({ lastCheckAt: now });
    // Offline, or the server did not answer: nothing to show; the next check tries again.
    const ready = await downloadCriticalUpdate().catch(() => false);
    if (ready && get().phase === 'none') set({ phase: 'waiting' });
  },
  returned: async (now) => {
    const { phase, laterAt, check } = get();
    if (phase === 'later' && mayAskAgain(laterAt, now)) set({ phase: 'waiting' });
    await check(now);
  },
  show: () => get().phase === 'waiting' && set({ phase: 'shown' }),
  later: (now) => get().phase === 'shown' && set({ phase: 'later', laterAt: now }),
  hidden: () => get().phase === 'shown' && set({ phase: 'waiting' }),
}));
