import { create } from 'zustand';

/**
 * Session status that drives the root auth gate (src/app/_layout.tsx):
 *   loading      → splash stays up
 *   signedOut    → (auth): Welcome → Phone → Code
 *   needsProfile → (auth)/profile (signed in, no name yet)
 *   ready        → (app): tabs
 *
 * Wave 2 wires this to Firebase Auth (onAuthStateChanged + the person document). Until then it
 * starts signed out, so the app always opens on onboarding.
 */
export type AuthStatus = 'loading' | 'signedOut' | 'needsProfile' | 'ready';

export type AuthUser = {
  uid: string;
  phoneNumber: string | null;
  displayName: string | null;
};

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  /** Wave 2 replaces these with real Firebase calls; kept as plain setters for the shell. */
  setSession(status: AuthStatus, user?: AuthUser | null): void;
  signOut(): void;
};

export const useAuthStore = create<AuthState>()((set) => ({
  status: 'signedOut',
  user: null,
  setSession: (status, user = null) => set({ status, user }),
  signOut: () => set({ status: 'signedOut', user: null }),
}));

export const selectStatus = (s: AuthState) => s.status;
