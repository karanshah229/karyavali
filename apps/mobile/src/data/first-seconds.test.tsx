import { act, renderHook } from '@testing-library/react-native';

import { useAuthStore } from '@/stores/auth';

import { registerCorpusConsumer, useOpenTasksKnown, type CorpusScope } from './corpus';
import { useMyTasks } from './queries';
import { FIRST_ANSWER_MS } from './subscribe';

/** What the task lists say in the first seconds, before the open tasks are known. */

type Snap = { docs: unknown[]; metadata: { hasPendingWrites: boolean; fromCache: boolean } };
type Listener = { next: (snap: Snap) => void; error: (e: unknown) => void; metadata: boolean };
type MockQ = { key: string };
const mockListeners = new Map<string, Listener>();

jest.mock('@react-native-firebase/firestore', () => {
  return {
    collection: (_db: unknown, path: string): MockQ => ({ key: path }),
    collectionGroup: (): MockQ => ({ key: 'mine' }),
    query: (q: MockQ, part: string): MockQ => ({ key: `${q.key} ${part}` }),
    where: (field: string, op: string, value: unknown) => `${field}${op}${String(value)}`,
    orderBy: () => '',
    limit: () => 'limit',
    onSnapshot: (q: MockQ, ...args: unknown[]) => {
      const [next, error] = args.filter((a) => typeof a === 'function') as [
        Listener['next'],
        Listener['error'],
      ];
      const metadata = args.some(
        (a) => (a as { includeMetadataChanges?: boolean }).includeMetadataChanges === true,
      );
      mockListeners.set(q.key, { next, error, metadata });
      return () => undefined;
    },
  };
});
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
let mockOnline = true;
jest.mock('@/hooks/use-network', () => ({ isOnlineNow: () => Promise.resolve(mockOnline) }));

const snap = (ids: string[], fromCache: boolean): Snap => ({
  metadata: { hasPendingWrites: false, fromCache },
  docs: ids.map((id) => ({
    id,
    ref: { path: `projects/home/tasks/${id}` },
    data: () => ({ title: id }),
    metadata: { hasPendingWrites: false, fromCache },
  })),
});
const STORED = true;
const SERVER = false;

beforeEach(() => {
  jest.useFakeTimers();
  mockListeners.clear();
  mockOnline = true;
  useAuthStore.setState({ pid: 'me' });
});
afterEach(() => jest.useRealTimers());

describe('My Tasks', () => {
  const send = (which: 'open' | 'done', s: Snap) =>
    act(async () => {
      const key = [...mockListeners.keys()].find((k) => k.includes('limit') === (which === 'done'));
      mockListeners.get(key ?? '')?.next(s);
    });

  it('is loading until the open tasks are known, also when the done ones came first', async () => {
    const { result } = await renderHook(() => useMyTasks());
    await send('done', snap(['d'], STORED));
    expect(result.current.loading).toBe(true);
    // Nothing stored here, and the server has not answered (KD-66).
    await send('open', snap([], STORED));
    expect(result.current.loading).toBe(true);
    await send('open', snap(['a'], SERVER));
    expect(result.current.loading).toBe(false);
    expect(result.current.data.map((t) => t.id)).toEqual(['a', 'd']);
  });

  it('shows stored open tasks at once, without the done ones', async () => {
    const { result } = await renderHook(() => useMyTasks());
    await send('open', snap(['a'], STORED));
    expect(result.current.loading).toBe(false);
  });

  it('without open tasks, waits for the done ones: "All done" or "Add your first task"', async () => {
    const { result } = await renderHook(() => useMyTasks());
    await send('open', snap([], SERVER));
    expect(result.current.loading).toBe(true);
    await send('done', snap([], SERVER));
    expect(result.current.loading).toBe(false);
  });

  it('does not wait for the server offline', async () => {
    mockOnline = false;
    const { result } = await renderHook(() => useMyTasks());
    await send('done', snap(['d'], STORED));
    await send('open', snap([], STORED));
    expect(result.current.loading).toBe(false);
  });
});

describe('open tasks of a project', () => {
  const setup = async (scopes: CorpusScope[] = ['board']) => {
    const consumer = registerCorpusConsumer((id, scope) => ({ key: `${scope}:${id}` }));
    consumer.update(['p'], scopes);
    const { result } = await renderHook(() => useOpenTasksKnown());
    const send = (key: string, s: Snap) =>
      act(async () => {
        mockListeners.get(key)?.next(s);
        await Promise.resolve();
        jest.advanceTimersByTime(50);
      });
    return { known: () => result.current('p'), send, consumer };
  };

  it('hears the server confirm what is stored: Firestore tells that only when asked to', async () => {
    const p = await setup();
    expect(mockListeners.get('board:p')?.metadata).toBe(true);
    p.consumer.release();
  });

  it.each([[[]], [['t']]])('are known once the server has answered (stored: %j)', async (ids) => {
    const p = await setup();
    expect(p.known()).toBe(false);
    // Stored tasks can be a part: My Tasks stores its own, from any project.
    await p.send('board:p', snap(ids, STORED));
    expect(p.known()).toBe(false);
    await p.send('board:p', snap(ids, SERVER));
    expect(p.known()).toBe(true);
    // Losing the connection later takes nothing away.
    await p.send('board:p', snap(ids, STORED));
    expect(p.known()).toBe(true);
    p.consumer.release();
  });

  it('do not wait for the server offline, nor longer than FIRST_ANSWER_MS', async () => {
    mockOnline = false;
    const offline = await setup();
    await offline.send('board:p', snap(['t'], STORED));
    expect(offline.known()).toBe(true);
    offline.consumer.release();

    mockOnline = true;
    const silent = await setup();
    await silent.send('board:p', snap([], STORED));
    expect(silent.known()).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(FIRST_ANSWER_MS + 50);
    });
    expect(silent.known()).toBe(true);
    silent.consumer.release();
  });

  it('stay unknown when they may not be read', async () => {
    const p = await setup();
    await p.send('board:p', snap([], STORED));
    await act(async () => {
      mockListeners.get('board:p')?.error({ code: 'firestore/permission-denied' });
      jest.advanceTimersByTime(FIRST_ANSWER_MS + 50);
    });
    expect(p.known()).toBe(false);
    p.consumer.release();
  });

  it('shared with me: known when both the assigned ones and those below are (KD-79)', async () => {
    const p = await setup(['assigned', 'below']);
    await p.send('assigned:p', snap(['t'], SERVER));
    expect(p.known()).toBe(false);
    await p.send('below:p', snap([], SERVER));
    expect(p.known()).toBe(true);
    p.consumer.release();
  });
});
