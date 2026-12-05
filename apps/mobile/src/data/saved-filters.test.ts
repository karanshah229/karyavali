import { toSavedFilterDoc } from './saved-filters';

jest.mock('@react-native-firebase/firestore', () => ({}));
jest.mock('@/lib/firebase', () => ({ db: jest.fn() }));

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
});
