import { moveSavedFilterDoc, toSavedFilterDoc, type SavedFilterDoc } from './saved-filters';

const mockBatch = { update: jest.fn(), commit: jest.fn(() => Promise.resolve()) };
jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db: unknown, path: string) => path,
  serverTimestamp: () => 'NOW',
  writeBatch: () => mockBatch,
}));
jest.mock('@/lib/firebase', () => ({ db: jest.fn() }));
jest.mock('@/stores/auth', () => ({ useAuthStore: { getState: () => ({ pid: 'me' }) } }));
jest.mock('./write', () => ({ commit: jest.fn() }));

const meta = { pending: false, fromCache: false };
const ts = (ms: number) => ({ toMillis: () => ms }) as never;

describe('toSavedFilterDoc', () => {
  it('maps a stored filter', () => {
    expect(
      toSavedFilterDoc(
        'f1',
        {
          name: 'Mine',
          scope: 'project',
          projectId: 'p1',
          query: { mine: true },
          createdAt: ts(5),
        },
        meta,
      ),
    ).toEqual({
      id: 'f1',
      name: 'Mine',
      scope: 'project',
      projectId: 'p1',
      query: { mine: true },
      order: null,
      createdAtMs: 5,
      ...meta,
    });
  });

  it('fills defaults and drops broken docs', () => {
    expect(toSavedFilterDoc('f2', { name: 'X', scope: 'my_tasks' }, meta)).toMatchObject({
      projectId: null,
      query: {},
      createdAtMs: null,
    });
    expect(toSavedFilterDoc('f3', { scope: 'project' }, meta)).toBeNull();
    expect(toSavedFilterDoc('f4', { name: 'X', scope: 'other' as never }, meta)).toBeNull();
  });

  it('keeps the order and the Projects list place (F-5d, F-5k)', () => {
    expect(toSavedFilterDoc('f5', { name: 'X', scope: 'projects', order: 2 }, meta)).toMatchObject({
      scope: 'projects',
      projectId: null,
      order: 2,
    });
  });
});

describe('moveSavedFilterDoc', () => {
  const place = ['a', 'b', 'c'].map(
    (id, i) =>
      ({
        id,
        name: id,
        scope: 'project',
        projectId: 'p',
        query: {},
        order: i === 2 ? 2 : null,
        createdAtMs: i,
        ...meta,
      }) as SavedFilterDoc,
  );

  beforeEach(() => mockBatch.update.mockClear());

  it('writes the new order of every filter that changes, in one batch', () => {
    moveSavedFilterDoc(place, place[2]!, 'up');
    expect(mockBatch.update.mock.calls).toEqual([
      ['people/me/savedFilters/a', { order: 0, updatedAt: 'NOW' }],
      ['people/me/savedFilters/c', { order: 1, updatedAt: 'NOW' }],
      ['people/me/savedFilters/b', { order: 2, updatedAt: 'NOW' }],
    ]);
  });

  it('does nothing at the ends', () => {
    moveSavedFilterDoc(place, place[0]!, 'up');
    expect(mockBatch.update).not.toHaveBeenCalled();
  });
});
