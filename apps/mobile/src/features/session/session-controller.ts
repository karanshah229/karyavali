/**
 * Session bootstrap (M0): Firebase Auth → pid claim → own people document → shell.
 *
 *   onAuthStateChanged(null)  → signedOut
 *   onAuthStateChanged(user)  → settingUp (splash at launch) → ensure pid claim (≤ ~10 s)
 *                             → subscribe people/{pid} → needsProfile | ready
 *   claim or document missing → setupFailed (retry() starts again)
 *
 * Firebase access goes through `SessionDeps` so the transitions are unit-tested without native
 * modules.
 */
import { useLocalProfile } from '@/features/profile/stores/local-profile';
import { useAuthStore, type AuthUser, type OwnProfile } from '@/stores/auth';

import { ensurePid, type ClaimsReader } from './ensure-pid';

export type SessionUser = AuthUser & { readClaims: ClaimsReader };

export type SessionDeps = {
  onAuthChanged(callback: (user: SessionUser | null) => void): () => void;
  subscribePerson(
    pid: string,
    onData: (profile: OwnProfile | null) => void,
    onError: (error: unknown) => void,
  ): () => void;
  /** How long to wait for the people document before failing. */
  personTimeoutMs?: number;
  claimTimeoutMs?: number;
};

let currentUser: SessionUser | null = null;
let stopPerson: (() => void) | null = null;
let personTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
let activeDeps: SessionDeps | null = null;

function clearPerson() {
  stopPerson?.();
  stopPerson = null;
  if (personTimer) clearTimeout(personTimer);
  personTimer = null;
}

/** Profile as the app should see it: a name saved on this phone wins until the server has it. */
export function mergeLocalProfile(profile: OwnProfile): OwnProfile {
  const pendingName = useLocalProfile.getState().pendingName;
  return pendingName ? { ...profile, displayName: pendingName } : profile;
}

async function bootstrap(deps: SessionDeps, user: SessionUser) {
  const run = ++generation;
  clearPerson();
  const store = useAuthStore.getState();
  store.setSettingUp({ uid: user.uid, phoneNumber: user.phoneNumber });

  let pid: string;
  try {
    pid = await ensurePid(user.readClaims, {
      timeoutMs: deps.claimTimeoutMs,
      fallbackPid: store.knownPids[user.uid] ?? null,
    });
  } catch {
    if (run === generation) useAuthStore.getState().setSetupFailed();
    return;
  }
  if (run !== generation) return;
  useAuthStore.getState().setPid(user.uid, pid);

  personTimer = setTimeout(() => {
    if (run === generation && !useAuthStore.getState().profile) {
      useAuthStore.getState().setSetupFailed();
    }
  }, deps.personTimeoutMs ?? 10_000);

  stopPerson = deps.subscribePerson(
    pid,
    (profile) => {
      if (run !== generation || !profile) return; // missing doc: wait (timer fails it)
      if (personTimer) clearTimeout(personTimer);
      personTimer = null;
      useAuthStore.getState().setProfile(mergeLocalProfile(profile));
    },
    () => {
      if (run === generation && !useAuthStore.getState().profile) {
        useAuthStore.getState().setSetupFailed();
      }
    },
  );
}

/** Starts listening to Firebase Auth. Returns a stop function. Call once from the root layout. */
export function startSession(deps: SessionDeps): () => void {
  activeDeps = deps;
  const unsubscribe = deps.onAuthChanged((user) => {
    currentUser = user;
    if (!user) {
      generation += 1;
      clearPerson();
      useAuthStore.getState().setSignedOut();
      return;
    }
    void bootstrap(deps, user);
  });
  return () => {
    unsubscribe();
    generation += 1;
    clearPerson();
    activeDeps = null;
  };
}

/** "Try again" on the setup error screen. */
export function retrySession() {
  if (activeDeps && currentUser) void bootstrap(activeDeps, currentUser);
}

/** Re-applies local profile changes (pending name) to the current profile. */
export function refreshProfileStatus() {
  const { profile, setProfile } = useAuthStore.getState();
  if (profile) setProfile(mergeLocalProfile(profile));
}
