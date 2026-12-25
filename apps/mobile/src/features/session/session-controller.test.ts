import { useLocalProfile } from '@/features/profile/stores/local-profile';
import { statusForProfile, useAuthStore, type OwnProfile } from '@/stores/auth';

import {
  refreshProfileStatus,
  retrySession,
  startSession,
  type SessionDeps,
  type SessionUser,
} from './session-controller';

type Harness = {
  deps: SessionDeps;
  emitAuth(user: SessionUser | null): void;
  emitPerson(profile: OwnProfile | null): void;
  failPerson(): void;
  subscribedPids: string[];
};

function harness(): Harness {
  let authCb: (user: SessionUser | null) => void = () => {};
  let personCb: (p: OwnProfile | null) => void = () => {};
  let errorCb: (e: unknown) => void = () => {};
  const subscribedPids: string[] = [];
  return {
    subscribedPids,
    deps: {
      onAuthChanged: (cb) => {
        authCb = cb;
        return () => {};
      },
      subscribePerson: (pid, onData, onError) => {
        subscribedPids.push(pid);
        personCb = onData;
        errorCb = onError;
        return () => {};
      },
      claimTimeoutMs: 50,
      personTimeoutMs: 1000,
    },
    emitAuth: (u) => authCb(u),
    emitPerson: (p) => personCb(p),
    failPerson: () => errorCb(new Error('denied')),
  };
}

const user = (claims: Record<string, unknown>): SessionUser => ({
  uid: 'u1',
  phoneNumber: '+919000000001',
  readClaims: async () => ({ claims }),
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  useAuthStore.setState({ status: 'loading', user: null, pid: null, profile: null, knownPids: {} });
  useLocalProfile.getState().reset();
});

describe('session controller', () => {
  it('goes signedOut when there is no user', () => {
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(null);
    expect(useAuthStore.getState().status).toBe('signedOut');
    stop();
  });

  it('keeps the splash at launch, then needsProfile for a new user', async () => {
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    expect(useAuthStore.getState().status).toBe('loading');
    await flush();
    expect(h.subscribedPids).toEqual(['p1']);
    expect(useAuthStore.getState().pid).toBe('p1');
    expect(useAuthStore.getState().knownPids).toEqual({ u1: 'p1' });
    h.emitPerson({ displayName: null, avatarUrl: null });
    expect(useAuthStore.getState().status).toBe('needsProfile');
    h.emitPerson({ displayName: 'Asha', avatarUrl: null });
    expect(useAuthStore.getState().status).toBe('ready');
    stop();
  });

  it('shows settingUp after a fresh sign-in (not at launch)', async () => {
    useAuthStore.setState({ status: 'signedOut' });
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    expect(useAuthStore.getState().status).toBe('settingUp');
    await flush();
    stop();
  });

  it('fails setup when the claim never appears, and retries', async () => {
    useAuthStore.setState({ status: 'signedOut' });
    const h = harness();
    const stop = startSession(h.deps);
    let claims: Record<string, unknown> = {};
    h.emitAuth({ uid: 'u1', phoneNumber: null, readClaims: async () => ({ claims }) });
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(useAuthStore.getState().status).toBe('setupFailed');
    claims = { pid: 'p9' };
    retrySession();
    await flush();
    expect(useAuthStore.getState().pid).toBe('p9');
    stop();
  });

  it('fails setup when the people document cannot be read', async () => {
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    await flush();
    h.failPerson();
    expect(useAuthStore.getState().status).toBe('setupFailed');
    stop();
  });

  it('fails setup when the people document never appears', async () => {
    jest.useFakeTimers();
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    await jest.advanceTimersByTimeAsync(0);
    h.emitPerson(null);
    expect(useAuthStore.getState().status).toBe('loading');
    await jest.advanceTimersByTimeAsync(1000);
    expect(useAuthStore.getState().status).toBe('setupFailed');
    stop();
    jest.useRealTimers();
  });

  it('treats a name saved on the phone as the profile name (offline O5)', async () => {
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    await flush();
    h.emitPerson({ displayName: null, avatarUrl: null });
    expect(useAuthStore.getState().status).toBe('needsProfile');
    useLocalProfile.getState().setPendingName('Ravi');
    refreshProfileStatus();
    expect(useAuthStore.getState().status).toBe('ready');
    expect(useAuthStore.getState().profile?.displayName).toBe('Ravi');
    stop();
  });

  describe('a person seen on this phone before (KD-82)', () => {
    /** A token whose read finishes only when told to, like a refresh over a slow network. */
    function slowToken() {
      let answer: (claims: Record<string, unknown>) => void = () => {};
      const read = new Promise<{ claims: Record<string, unknown> }>((resolve) => {
        answer = (claims) => resolve({ claims });
      });
      return { user: { uid: 'u1', phoneNumber: null, readClaims: () => read }, answer };
    }

    beforeEach(() => useAuthStore.setState({ knownPids: { u1: 'p1' } }));

    it('opens without waiting for the token', async () => {
      const h = harness();
      const stop = startSession(h.deps);
      const token = slowToken();
      h.emitAuth(token.user);
      await flush();
      h.emitPerson({ displayName: 'Asha', avatarUrl: null });
      expect(useAuthStore.getState().status).toBe('ready');
      token.answer({ pid: 'p1' });
      await flush();
      expect(h.subscribedPids).toEqual(['p1']);
      expect(useAuthStore.getState().status).toBe('ready');
      stop();
    });

    it('moves to the pid in the token when it is another one', async () => {
      const h = harness();
      const stop = startSession(h.deps);
      const token = slowToken();
      h.emitAuth(token.user);
      await flush();
      h.failPerson(); // the old pid's profile may no longer be readable
      expect(useAuthStore.getState().status).toBe('loading');
      token.answer({ pid: 'p2' });
      await flush();
      expect(h.subscribedPids).toEqual(['p1', 'p2']);
      h.emitPerson({ displayName: 'Asha', avatarUrl: null });
      expect(useAuthStore.getState()).toMatchObject({ status: 'ready', pid: 'p2' });
      stop();
    });

    it('fails once the token confirms the pid and the profile could not be read', async () => {
      const h = harness();
      const stop = startSession(h.deps);
      const token = slowToken();
      h.emitAuth(token.user);
      await flush();
      h.failPerson();
      token.answer({ pid: 'p1' });
      await flush();
      expect(useAuthStore.getState().status).toBe('setupFailed');
      stop();
    });
  });

  it('signs out cleanly after being signed in', async () => {
    const h = harness();
    const stop = startSession(h.deps);
    h.emitAuth(user({ pid: 'p1' }));
    await flush();
    h.emitPerson({ displayName: 'Asha', avatarUrl: null });
    h.emitAuth(null);
    const s = useAuthStore.getState();
    expect([s.status, s.pid, s.profile, s.user]).toEqual(['signedOut', null, null, null]);
    stop();
  });
});

describe('statusForProfile', () => {
  it('needs a non-blank name', () => {
    expect(statusForProfile(null)).toBe('needsProfile');
    expect(statusForProfile({ displayName: '  ', avatarUrl: null })).toBe('needsProfile');
    expect(statusForProfile({ displayName: 'A', avatarUrl: null })).toBe('ready');
  });
});
