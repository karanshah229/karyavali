import NetInfo from '@react-native-community/netinfo';

import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { createSubtask } from './mutations';
import { useWriteErrors } from './write';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => () => {}),
}));
// What the listener of mutations.ts hears; kept here because mocks are reset between tests.
const network = jest.mocked(NetInfo.addEventListener).mock.calls[0]![0] as (s: object) => void;
const mockSet = jest.fn((..._a: unknown[]): Promise<void> => Promise.resolve());
jest.mock('@react-native-firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => path,
  doc: (_db: unknown, path?: string) => (path ? path : { id: 'new1' }),
  serverTimestamp: () => 'now',
  setDoc: (...a: unknown[]) => mockSet(...a),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));

const refused = (code: string) => Promise.reject(Object.assign(new Error(code), { code }));
const written = () => mockSet.mock.calls.map((c) => c[1] as Record<string, unknown>);
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const parent = makeTask({ id: 'p1', assigneeIds: ['raj'], inheritedIds: ['amit'] });

describe('createSubtask (KD-77)', () => {
  beforeEach(() => {
    mockSet.mockReset().mockResolvedValue(undefined);
    useAuthStore.setState({ pid: 'me' });
    network({ isConnected: true, isInternetReachable: null });
    useWriteErrors.getState().clear();
  });

  it('names the people assigned above it', () => {
    createSubtask(makeProject(), parent, 'Book');
    expect(written()).toEqual([
      expect.objectContaining({ parentId: 'p1', inheritedIds: ['amit', 'raj'] }),
    ]);
  });

  it.each([
    ['no connection', { isConnected: false, isInternetReachable: false }],
    ['no internet', { isConnected: true, isInternetReachable: false }],
    ['not known yet', { isConnected: null, isInternetReachable: null }],
  ])('leaves the list to the server: %s', async (_why, state) => {
    network(state);
    mockSet.mockImplementation(() => refused('permission-denied'));
    createSubtask(makeProject(), parent, 'Book');
    await flush();
    expect(written()).toHaveLength(1);
    expect(written()[0]).not.toHaveProperty('inheritedIds');
  });

  it('keeps only my own name without a connection, so I see and may change what I added', async () => {
    network({ isConnected: false, isInternetReachable: false });
    createSubtask(makeProject(), makeTask({ id: 'p1', assigneeIds: ['raj', 'me'] }), 'Book');
    createSubtask(makeProject(), { ...parent, inheritedIds: ['amit', 'me'] }, 'Pack');
    await flush();
    expect(written().map((t) => t.inheritedIds)).toEqual([['me'], ['me']]);
  });

  it('leaves the list out when nobody is, and then does not try again', async () => {
    mockSet.mockImplementation(() => refused('permission-denied'));
    createSubtask(makeProject(), makeTask({ id: 'p1' }), 'Book');
    await flush();
    expect(written()).toHaveLength(1);
    expect(written()[0]).not.toHaveProperty('inheritedIds');
    expect(useWriteErrors.getState().errors).toHaveLength(1);
  });

  it.each([
    ['web', 'permission-denied'],
    ['Android', 'firestore/permission-denied'],
  ])('saves the subtask without the list when the rules refuse it (%s)', async (_on, code) => {
    mockSet.mockImplementationOnce(() => refused(code));
    createSubtask(makeProject(), parent, 'Book');
    await flush();
    expect(written()).toHaveLength(2);
    expect(written()[1]).toMatchObject({ title: 'Book', parentId: 'p1' });
    expect(written()[1]).not.toHaveProperty('inheritedIds');
    expect(useWriteErrors.getState().errors).toEqual([]);
  });

  it('reports the refusal of the second write, and other errors at once', async () => {
    mockSet.mockImplementation(() => refused('permission-denied'));
    createSubtask(makeProject(), parent, 'Book');
    await flush();
    expect(written()).toHaveLength(2);
    expect(useWriteErrors.getState().errors).toHaveLength(1);
    mockSet.mockImplementation(() => refused('unavailable'));
    createSubtask(makeProject(), parent, 'Book');
    await flush();
    expect(written()).toHaveLength(3);
    expect(useWriteErrors.getState().errors).toHaveLength(2);
  });
});
