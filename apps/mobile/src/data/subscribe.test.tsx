import { act, renderHook } from '@testing-library/react-native';

import {
  FIRST_ANSWER_MS,
  MAX_RETRIES_WITHOUT_DATA,
  RETRY_MAX_MS,
  retryDelay,
  useLiveDoc,
  useLiveQuery,
} from './subscribe';

type Listener = {
  next: (snap: unknown) => void;
  error: (e: unknown) => void;
  unsubscribe: jest.Mock;
};

const listeners: Listener[] = [];

jest.mock('@react-native-firebase/firestore', () => ({
  onSnapshot: (_ref: unknown, _opts: unknown, next: Listener['next'], error: Listener['error']) => {
    const unsubscribe = jest.fn();
    listeners.push({ next, error, unsubscribe });
    return unsubscribe;
  },
}));

let mockOnline = true;
jest.mock('@/hooks/use-network', () => ({ isOnlineNow: () => Promise.resolve(mockOnline) }));

const meta = { hasPendingWrites: false, fromCache: false };
const docSnap = (data: Record<string, unknown> | null, pending = false) => ({
  exists: () => data !== null,
  data: () => data,
  metadata: { ...meta, hasPendingWrites: pending, fromCache: pending },
});
const denied = { code: 'firestore/permission-denied' };
const last = () => listeners[listeners.length - 1];

describe('retryDelay', () => {
  it('doubles from 300 ms and caps at 2 s', () => {
    expect(retryDelay(0, false)).toBe(300);
    expect(retryDelay(1, false)).toBe(600);
    expect(retryDelay(2, false)).toBe(1200);
    expect(retryDelay(3, false)).toBe(RETRY_MAX_MS);
    expect(retryDelay(50, true)).toBe(RETRY_MAX_MS);
  });

  it('gives up without data, never with data', () => {
    expect(retryDelay(MAX_RETRIES_WITHOUT_DATA, false)).toBeNull();
    expect(retryDelay(MAX_RETRIES_WITHOUT_DATA, true)).toBe(RETRY_MAX_MS);
  });
});

describe('live listeners re-attach after an error', () => {
  beforeEach(() => {
    listeners.length = 0;
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('a doc denied on first listen (not on the server yet) loads on retry', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:p1',
        () => ({}) as never,
        (d) => (d.data() as { name: string }).name,
      ),
    );
    await act(async () => listeners[0]?.error(denied));
    expect(result.current).toMatchObject({ loading: true, missing: false, data: null });
    await act(async () => {
      jest.advanceTimersByTime(retryDelay(0, false) ?? 0);
    });
    expect(listeners).toHaveLength(2);
    expect(listeners[0]?.unsubscribe).toHaveBeenCalled();
    await act(async () => listeners[1]?.next(docSnap({ name: 'Home' })));
    expect(result.current).toMatchObject({ loading: false, missing: false, data: 'Home' });
  });

  it('keeps retrying every 2 s while the local (pending) document exists', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:p2',
        () => ({}) as never,
        (d) => (d.data() as { name: string }).name,
      ),
    );
    await act(async () => listeners[0]?.next(docSnap({ name: 'Trip' }, true)));
    for (let i = 0; i < MAX_RETRIES_WITHOUT_DATA + 3; i++) {
      await act(async () => last()?.error(denied));
      expect(result.current.data).toBe('Trip');
      await act(async () => {
        jest.advanceTimersByTime(RETRY_MAX_MS);
      });
    }
    expect(listeners.length).toBe(MAX_RETRIES_WITHOUT_DATA + 4);
    expect(result.current).toMatchObject({ data: 'Trip', missing: false });
  });

  it('without any data, reports the error after the last retry', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:p3',
        () => ({}) as never,
        () => 'x',
      ),
    );
    for (let i = 0; i < MAX_RETRIES_WITHOUT_DATA; i++) {
      await act(async () => last()?.error(denied));
      await act(async () => {
        jest.advanceTimersByTime(RETRY_MAX_MS);
      });
    }
    await act(async () => last()?.error(denied));
    expect(result.current).toMatchObject({ loading: false, missing: true, error: denied.code });
  });

  it('a denied query retries and then delivers its documents', async () => {
    const { result } = await renderHook(() =>
      useLiveQuery(
        'board:p1',
        () => ({}) as never,
        (d) => d.id,
      ),
    );
    await act(async () => listeners[0]?.error(denied));
    expect(result.current.loading).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(retryDelay(0, false) ?? 0);
    });
    await act(async () =>
      listeners[1]?.next({ docs: [{ id: 't1', metadata: meta, data: () => ({}) }] }),
    );
    expect(result.current).toMatchObject({ loading: false, data: ['t1'], error: null });
  });
});

/**
 * Offline-sync stall (wave 2, emulator): after a cold start J3 stayed on its skeleton with
 * "J3 still loading … docLoading=true listedProjects=0" although the Projects list (same query)
 * had just shown the project. J3 attached fresh listeners and got no answer from them; nothing
 * ever ended the loading state.
 */
describe('J3 never waits forever', () => {
  const query = { docs: [{ id: 'p1', metadata: meta, data: () => ({}) }] };
  beforeEach(() => {
    listeners.length = 0;
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('a second screen on the same query has its data at once, on one listener', async () => {
    const first = await renderHook(() =>
      useLiveQuery(
        'projects:shared-1',
        () => ({}) as never,
        (d) => d.id,
      ),
    );
    await act(async () => listeners[0]?.next(query));
    const second = await renderHook(() =>
      useLiveQuery(
        'projects:shared-1',
        () => ({}) as never,
        (d) => d.id,
      ),
    );
    expect(second.result.current).toMatchObject({ loading: false, data: ['p1'], error: null });
    expect(listeners).toHaveLength(1);
    await act(async () =>
      listeners[0]?.next({ docs: [...query.docs, { id: 'p2', metadata: meta, data: () => ({}) }] }),
    );
    expect(first.result.current.data).toEqual(['p1', 'p2']);
    expect(second.result.current.data).toEqual(['p1', 'p2']);
    await first.unmount();
    expect(listeners[0]?.unsubscribe).not.toHaveBeenCalled();
    await second.unmount();
    expect(listeners[0]?.unsubscribe).toHaveBeenCalled();
  });

  it('a document only missing from the cache stops loading, and still loads later', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:cache-miss',
        () => ({}) as never,
        (d) => (d.data() as { name: string }).name,
      ),
    );
    await act(async () =>
      listeners[0]?.next({
        exists: () => false,
        data: () => null,
        metadata: { ...meta, fromCache: true },
      }),
    );
    expect(result.current.loading).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(FIRST_ANSWER_MS);
    });
    expect(result.current).toMatchObject({ loading: false, missing: false, error: 'timeout' });
    await act(async () => listeners[0]?.next(docSnap({ name: 'Home' })));
    expect(result.current).toMatchObject({ loading: false, data: 'Home', error: null });
  });

  it('a document listener that never answers stops loading too', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:silent',
        () => ({}) as never,
        () => 'x',
      ),
    );
    await act(async () => {
      jest.advanceTimersByTime(FIRST_ANSWER_MS - 1);
    });
    expect(result.current.loading).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toMatchObject({ loading: false, missing: false, error: 'timeout' });
  });
});

describe('an empty list the server has not confirmed (KD-66)', () => {
  beforeEach(() => {
    listeners.length = 0;
    mockOnline = true;
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  const list = (key: string) =>
    renderHook(() =>
      useLiveQuery(
        key,
        () => ({}) as never,
        (d) => d.id,
      ),
    );
  const nothingStored = { docs: [], metadata: { ...meta, fromCache: true } };
  const task = { id: 't1', metadata: meta, data: () => ({}) };

  it('is unconfirmed until the server answers', async () => {
    const { result } = await list('e1');
    await act(async () => listeners[0]?.next(nothingStored));
    expect(result.current).toMatchObject({ loading: false, data: [], unconfirmed: true });
    await act(async () => listeners[0]?.next({ docs: [task], metadata: meta }));
    expect(result.current).toEqual({ loading: false, data: ['t1'], error: null, answered: true });
  });

  it('is empty at once when the server says so', async () => {
    const { result } = await list('e2');
    await act(async () => listeners[0]?.next({ docs: [], metadata: meta }));
    expect(result.current).toEqual({ loading: false, data: [], error: null, answered: true });
  });

  it('is empty at once offline, and after 10 s when the server stays silent', async () => {
    mockOnline = false;
    const offline = await list('e3');
    await act(async () => listeners[0]?.next(nothingStored));
    expect(offline.result.current).toEqual({ loading: false, data: [], error: null });

    mockOnline = true;
    const silent = await list('e4');
    await act(async () => listeners[1]?.next(nothingStored));
    expect(silent.result.current.unconfirmed).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(FIRST_ANSWER_MS);
    });
    expect(silent.result.current).toEqual({ loading: false, data: [], error: null });
  });

  it('shows an empty list at once when its last task goes while offline', async () => {
    const { result } = await list('e5');
    await act(async () => listeners[0]?.next({ docs: [task], metadata: meta }));
    await act(async () => listeners[0]?.next(nothingStored));
    expect(result.current).toEqual({
      loading: false,
      data: [],
      error: null,
      answered: true,
      fromCache: true,
    });
  });

  it('says when a list is all there is, not only what is stored here (KD-65)', async () => {
    const { result } = await list('e6');
    const stored = { docs: [task], metadata: { ...meta, fromCache: true } };
    await act(async () => listeners[0]?.next(stored));
    expect(result.current).toEqual({ loading: false, data: ['t1'], error: null, fromCache: true });
    await act(async () => listeners[0]?.next({ docs: [task], metadata: meta }));
    expect(result.current.answered).toBe(true);
    expect(result.current.fromCache).toBeUndefined();
    // Going offline later takes nothing away.
    await act(async () => listeners[0]?.next(stored));
    expect(result.current.answered).toBe(true);
    expect(result.current.fromCache).toBe(true);
  });
});
