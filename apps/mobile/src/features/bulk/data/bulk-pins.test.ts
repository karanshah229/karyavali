import type { Pin } from '@/data/types';
import { useAuthStore } from '@/stores/auth';

import { pinMany } from './bulk-pins';

type Op = { path: string; data?: { order: string; kind: string; taskId: string } };
const mockBatches: Op[][] = [];
const mockToast = jest.fn();
jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db: unknown, path: string) => path,
  writeBatch: () => {
    const ops: Op[] = [];
    mockBatches.push(ops);
    return {
      set: (path: string, data: Op['data']) => ops.push({ path, data }),
      delete: (path: string) => ops.push({ path }),
      commit: () => Promise.resolve(),
    };
  },
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@/data/write', () => ({ commit: jest.fn() }));
jest.mock('./bulk-write', () => ({
  chunk: (list: unknown[], n: number) =>
    Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n)),
}));
jest.mock('@/components/ui/toast', () => ({ toast: (text: string) => mockToast(text) }));

const task = (id: string) => ({ projectId: 'home', id });

beforeEach(() => {
  mockBatches.length = 0;
  mockToast.mockClear();
  useAuthStore.setState({ pid: 'me' });
});

describe('pinMany (KD-60)', () => {
  it('puts new pins after the last pinned task, in groups of 100', () => {
    const pins = [
      { id: 'p', kind: 'task', projectId: 'home', taskId: 'z', order: 'a5' },
      { id: 'q', kind: 'project', projectId: 'home', taskId: null, order: 'z9' },
    ] as Pin[];
    pinMany(
      Array.from({ length: 130 }, (_, i) => task(`t${i}`)),
      true,
      pins,
    );
    expect(mockBatches.map((b) => b.length)).toEqual([100, 30]);
    const all = mockBatches.flat();
    expect(all[0]).toMatchObject({
      path: 'people/me/pins/t_home_t0',
      data: { kind: 'task', taskId: 't0' },
    });
    const orders = all.map((o) => o.data?.order ?? '');
    expect(orders[0]! > 'a5' && orders[0]! < 'z9').toBe(true);
    expect([...orders].sort()).toEqual(orders);
    expect(mockToast).toHaveBeenCalledWith('Pinned 130 tasks');
  });

  it('unpins', () => {
    pinMany([task('a')], false, []);
    expect(mockBatches).toEqual([[{ path: 'people/me/pins/t_home_a' }]]);
    expect(mockToast).toHaveBeenCalledWith('Unpinned 1 task');
  });
});
