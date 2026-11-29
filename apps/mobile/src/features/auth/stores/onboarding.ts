import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/** How long a sent code is treated as usable for resuming at Enter code (ux-spec F1 variants). */
export const CODE_VALIDITY_MS = 5 * 60 * 1000;

/**
 * Resend countdown in seconds. It is also the auto-retrieval timeout passed to the provider on
 * Android (verifyPhoneNumber), so the countdown ends when the provider stops waiting for the SMS.
 */
export const RESEND_AFTER_S = 30;

export type PendingVerification = {
  e164: string;
  region: string;
  verificationId: string;
  sentAt: number;
};

type OnboardingState = {
  /** Code sent and not used yet. Persisted so a killed app resumes at Enter code. */
  pending: PendingVerification | null;
  /** Code read from the SMS by the provider (Android auto-retrieval). */
  autoCode: string | null;
  /** Last number typed, for "Change" (prefill). */
  lastNumber: { e164: string; region: string } | null;
  setPending(pending: PendingVerification): void;
  setAutoCode(code: string | null): void;
  clear(): void;
};

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      pending: null,
      autoCode: null,
      lastNumber: null,
      // autoCode is kept: on Android the provider can read the SMS before the id is stored.
      setPending: (pending) =>
        set({ pending, lastNumber: { e164: pending.e164, region: pending.region } }),
      setAutoCode: (autoCode) => set({ autoCode }),
      clear: () => set({ pending: null, autoCode: null }),
    }),
    {
      name: 'karyavali.onboarding',
      storage: persistStorage,
      partialize: (s) => ({ pending: s.pending, lastNumber: s.lastNumber }),
    },
  ),
);

/** True when a sent code is recent enough to resume at Enter code. */
export function isPendingFresh(pending: PendingVerification | null, now = Date.now()): boolean {
  return !!pending && now - pending.sentAt < CODE_VALIDITY_MS;
}
