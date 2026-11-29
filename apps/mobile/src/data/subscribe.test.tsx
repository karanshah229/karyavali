import { act, renderHook } from '@testing-library/react-native';

import { RETRY_DELAYS, useLiveDoc, useLiveQuery } from './subscribe';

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

const meta = { hasPendingWrites: false, fromCache: false };
const docSnap = (data: Record<string, unknown> | null) => ({
  exists: () => data !== null,
  data: () => data,
  metadata: meta,
});
const denied = { code: 'firestore/permission-denied' };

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

  it('a doc denied on first listen (just created, not on the server yet) loads on retry', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:p1',
        () => ({}) as never,
        (d) => (d.data() as { name: string }).name,
      ),
    );
    expect(listeners).toHaveLength(1);
    await act(async () => listeners[0]?.error(denied));
    // Still loading, never "missing", while the listener is re-attached.
    expect(result.current).toMatchObject({ loading: true, missing: false, data: null });
    await act(async () => {
      jest.advanceTimersByTime(RETRY_DELAYS[0] ?? 0);
    });
    expect(listeners).toHaveLength(2);
    expect(listeners[0]?.unsubscribe).toHaveBeenCalled();
    await act(async () => listeners[1]?.next(docSnap({ name: 'Home' })));
    expect(result.current).toMatchObject({ loading: false, missing: false, data: 'Home' });
  });

  it('keeps the last document while retrying, and reports missing only after giving up', async () => {
    const { result } = await renderHook(() =>
      useLiveDoc(
        'project:p2',
        () => ({}) as never,
        (d) => (d.data() as { name: string }).name,
      ),
    );
    await act(async () => listeners[0]?.next(docSnap({ name: 'Trip' })));
    for (const delay of RETRY_DELAYS) {
      await act(async () => listeners[listeners.length - 1]?.error(denied));
      expect(result.current.data).toBe('Trip');
      await act(async () => {
        jest.advanceTimersByTime(delay);
      });
    }
    await act(async () => listeners[listeners.length - 1]?.error(denied));
    expect(result.current).toMatchObject({ data: 'Trip', missing: false, error: denied.code });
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
      jest.advanceTimersByTime(RETRY_DELAYS[0] ?? 0);
    });
    await act(async () =>
      listeners[1]?.next({ docs: [{ id: 't1', metadata: meta, data: () => ({}) }] }),
    );
    expect(result.current).toMatchObject({ loading: false, data: ['t1'], error: null });
  });
});
