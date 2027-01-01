import { renderHook } from '@testing-library/react-native';

import * as subscribe from '@/data/subscribe';
import { useAuthStore } from '@/stores/auth';

import { useForYouCount, useInbox } from './inbox';

import type { InboxDoc, InboxFilter } from '../domain/inbox-view';

jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn(),
  limit: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(() => ({})),
  where: jest.fn(),
}));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('@/data/mutations', () => ({ ts: jest.fn() }));
jest.mock('@/data/write', () => ({ commit: jest.fn() }));
jest.mock('@/data/subscribe', () => ({ useLiveQuery: jest.fn(), useLiveDoc: jest.fn() }));

const live = subscribe.useLiveQuery as jest.Mock;
const ROWS = [{ id: 'a' }, { id: 'b' }] as InboxDoc[];
const NONE: InboxDoc[] = [];
const LOADING = { data: NONE, loading: true, error: null };

beforeEach(() => useAuthStore.setState({ pid: 'me' }));

/** `useInbox` through a row of answers of the list listener. */
async function through(...states: object[]) {
  live.mockReturnValue(states[0]);
  const { result, rerender } = await renderHook(
    (p: { filter: Exclude<InboxFilter, 'unread'>; pages: number }) => useInbox(p.filter, p.pages),
    { initialProps: { filter: 'all', pages: 1 } },
  );
  for (const s of states.slice(1)) {
    live.mockReturnValue(s);
    await rerender({ filter: 'all', pages: 1 });
  }
  return { result, rerender };
}

describe('useInbox (KD-104): empty only when the server said so', () => {
  it('waits while nothing is stored here and the server has not answered', async () => {
    const { result } = await through(LOADING, { ...LOADING, loading: false, unconfirmed: true });
    expect(result.current).toMatchObject({ loading: true, answered: false, data: [] });
  });

  it('a failed or silent load is not an answer', async () => {
    const failed = await through(LOADING, { data: NONE, loading: false, error: 'unavailable' });
    expect(failed.result.current).toMatchObject({ loading: false, answered: false });
    const silent = await through(LOADING, { data: NONE, loading: false, error: null });
    expect(silent.result.current).toMatchObject({ loading: false, answered: false });
  });

  it('the server says that there is nothing', async () => {
    const { result } = await through(LOADING, { ...LOADING, loading: false, answered: true });
    expect(result.current).toMatchObject({ loading: false, answered: true, hasMore: false });
  });

  it('keeps the rows while the next page loads, and does not call them all', async () => {
    const { result, rerender } = await through({
      data: ROWS,
      loading: false,
      error: null,
      answered: true,
    });
    expect(result.current).toMatchObject({ data: ROWS, answered: true });
    live.mockReturnValue(LOADING);
    await rerender({ filter: 'all', pages: 2 });
    expect(result.current).toMatchObject({ data: ROWS, loading: false, answered: false });
    // Another filter starts on its own.
    await rerender({ filter: 'mentions', pages: 1 });
    expect(result.current).toMatchObject({ data: [], loading: true });
  });
});

it('a row marked as read offline is read at once, before the server set the time (KD-104)', async () => {
  const { result } = await through(LOADING);
  expect(result.current.loading).toBe(true);
  const map = live.mock.calls.at(-1)[2];
  const estimate = { toMillis: () => 5 };
  const data = (options?: { serverTimestamps?: string }) => ({
    type: 'nudged',
    readAt: options?.serverTimestamps === 'estimate' ? estimate : null,
  });
  expect(map({ id: 'a', data }, { pending: true }).readAt).toBe(estimate);
});

it('the number on the tab: what waits for me, and nothing until the rows are here (KD-104)', async () => {
  const doc = (id: string, type: string) => ({
    id,
    type,
    types: [type],
    taskId: id,
    actorIds: [],
    meta: {},
    createdAt: { toMillis: () => 5 },
    readAt: null,
  });
  live.mockReturnValue(LOADING);
  const { result, rerender } = await renderHook(() => useForYouCount());
  expect(result.current).toBe(0);
  live.mockReturnValue({
    data: [doc('a', 'assigned'), doc('b', 'commented'), doc('c', 'mentioned')],
    loading: false,
    error: null,
  });
  await rerender({});
  expect(result.current).toBe(2);
});
