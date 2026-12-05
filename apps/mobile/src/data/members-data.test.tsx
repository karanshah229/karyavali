import { act, renderHook } from '@testing-library/react-native';

import {
  callableErrorCode,
  isNetworkError,
  opsByPerson,
  retryMemberOp,
  runMemberCall,
  useMemberOps,
} from './member-ops';
import { roleOf } from './members';
import { peopleListenerCount, usePeopleStore, usePublicPeople } from './people';

type NetListener = (state: { isConnected: boolean; isInternetReachable: boolean }) => void;
const mockNetListeners: NetListener[] = [];
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (fn: NetListener) => {
      mockNetListeners.push(fn);
      return () => undefined;
    },
  },
}));

const mockSnapshots = new Map<string, (snap: unknown) => void>();
const mockUnsubscribed: string[] = [];
jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db: unknown, path: string) => ({ path }),
  onSnapshot: (ref: { path: string }, next: (snap: unknown) => void) => {
    mockSnapshots.set(ref.path, next);
    return () => mockUnsubscribed.push(ref.path);
  },
  collection: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  serverTimestamp: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  writeBatch: jest.fn(),
}));
jest.mock('@react-native-firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('@/lib/firebase', () => ({ db: () => ({}), functions: () => ({}) }));

const flush = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
const offline = { code: 'functions/unavailable' };

describe('member operation queue', () => {
  beforeEach(() => useMemberOps.setState({ ops: {} }));

  it('stays pending offline and runs again when the phone is online', async () => {
    const run = jest.fn().mockRejectedValueOnce(offline).mockResolvedValueOnce({ ok: true });
    runMemberCall({ key: 'remove:p/amit', projectId: 'p', personId: 'amit' }, run);
    await flush();
    expect(useMemberOps.getState().ops['remove:p/amit']?.status).toBe('pending');
    expect(opsByPerson(useMemberOps.getState().ops, 'p').get('amit')?.status).toBe('pending');
    mockNetListeners.forEach((fn) => fn({ isConnected: true, isInternetReachable: true }));
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    expect(useMemberOps.getState().ops['remove:p/amit']).toBeUndefined();
  });

  it('marks a refusal as failed and retries on "Try again"', async () => {
    const run = jest
      .fn()
      .mockRejectedValueOnce({
        code: 'functions/failed-precondition',
        details: { code: 'not_owner' },
      })
      .mockResolvedValueOnce({ ok: true });
    runMemberCall({ key: 'leave:p', projectId: 'p', personId: 'me' }, run);
    await flush();
    expect(useMemberOps.getState().ops['leave:p']).toMatchObject({
      status: 'failed',
      code: 'not_owner',
    });
    retryMemberOp('leave:p');
    await flush();
    expect(useMemberOps.getState().ops['leave:p']).toBeUndefined();
  });

  it('reads callable error codes', () => {
    expect(callableErrorCode({ code: 'functions/not-found' })).toBe('not-found');
    expect(callableErrorCode(null)).toBe('unknown');
    expect(isNetworkError(offline)).toBe(true);
    expect(isNetworkError({ code: 'functions/permission-denied' })).toBe(false);
  });
});

describe('roleOf', () => {
  it('is owner from the project, else the member doc role', () => {
    expect(roleOf('a', { ownerId: 'a' }, null)).toBe('owner');
    expect(roleOf('b', { ownerId: 'a' }, { role: 'viewer' })).toBe('viewer');
    expect(roleOf('b', { ownerId: 'a' }, null)).toBeNull();
    expect(roleOf(null, { ownerId: 'a' }, null)).toBeNull();
  });
});

describe('usePublicPeople', () => {
  it('shares one listener per person and releases it on unmount', async () => {
    const a = await renderHook(() => usePublicPeople(['p1', 'p2']));
    const b = await renderHook(() => usePublicPeople(['p1']));
    expect(peopleListenerCount()).toBe(2);
    await flush();
    await act(async () =>
      mockSnapshots.get('peoplePublic/p1')?.({
        data: () => ({ state: 'active', displayName: 'Amit', avatarUrl: null, phoneMasked: 'x' }),
      }),
    );
    expect(usePeopleStore.getState().people.p1?.displayName).toBe('Amit');
    await a.unmount();
    await flush();
    expect(peopleListenerCount()).toBe(1);
    expect(mockUnsubscribed).toContain('peoplePublic/p2');
    await b.unmount();
    expect(peopleListenerCount()).toBe(0);
  });
});
