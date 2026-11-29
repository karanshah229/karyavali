import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/**
 * Session status that drives the root auth gate (src/app/_layout.tsx):
 *   loading      → splash stays up (app launch, until the first auth answer and bootstrap)
 *   signedOut    → (auth): Welcome → Phone → Code
 *   settingUp    → "Setting up your account…" (just signed in: waiting for the pid claim and
 *                  the people document)
 *   setupFailed  → error with "Try again" (no claim or no people document after ~10 s)
 *   needsProfile → (auth) Your profile (signed in, no name yet)
 *   ready        → (app): tabs
 *
 * Transitions are driven by src/features/session/session-controller.ts.
 */
export type AuthStatus =
  'loading' | 'signedOut' | 'settingUp' | 'setupFailed' | 'needsProfile' | 'ready';

export type AuthUser = {
  uid: string;
  phoneNumber: string | null;
};

/** The signed-in person's own profile (people/{pid}), plus local-only bits. */
export type OwnProfile = {
  displayName: string | null;
  avatarUrl: string | null;
};

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  /** personId from the `pid` custom claim. */
  pid: string | null;
  profile: OwnProfile | null;
  /** Last known uid → pid, so an offline launch with an expired token still knows the pid. */
  knownPids: Record<string, string>;
  setSignedOut(): void;
  setSettingUp(user: AuthUser): void;
  setSetupFailed(): void;
  setPid(uid: string, pid: string): void;
  setProfile(profile: OwnProfile): void;
};

/** needsProfile until the person has a name; ready after. */
export function statusForProfile(profile: OwnProfile | null): AuthStatus {
  return profile?.displayName?.trim() ? 'ready' : 'needsProfile';
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      status: 'loading',
      user: null,
      pid: null,
      profile: null,
      knownPids: {},
      setSignedOut: () => set({ status: 'signedOut', user: null, pid: null, profile: null }),
      setSettingUp: (user) =>
        set((s) => ({
          user,
          // At launch the splash stays up instead of a "setting up" screen.
          status: s.status === 'loading' ? 'loading' : 'settingUp',
        })),
      setSetupFailed: () => set({ status: 'setupFailed' }),
      setPid: (uid, pid) => set((s) => ({ pid, knownPids: { ...s.knownPids, [uid]: pid } })),
      setProfile: (profile) => set({ profile, status: statusForProfile(profile) }),
    }),
    {
      name: 'karyavali.auth',
      storage: persistStorage,
      // Only the uid → pid map survives restarts; the session itself comes from Firebase Auth.
      partialize: (s) => ({ knownPids: s.knownPids }),
    },
  ),
);

export const selectStatus = (s: AuthState) => s.status;
