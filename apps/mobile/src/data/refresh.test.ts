import { REFRESH_TIMEOUT_MS, refreshFromServer } from './refresh';

jest.unmock('@/data/refresh');

const mockGet = jest.fn();
const mockCalls: string[] = [];

jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDocFromServer: (ref: unknown) => mockGet(ref),
  disableNetwork: async () => void mockCalls.push('off'),
  enableNetwork: async () => void mockCalls.push('on'),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('./subscribe', () => ({ restartFailedQueries: () => void mockCalls.push('restart') }));

beforeEach(() => {
  mockGet.mockReset();
  mockCalls.length = 0;
});

describe('refreshFromServer', () => {
  it('leaves a working connection alone', async () => {
    mockGet.mockResolvedValue({});
    await refreshFromServer('me');
    expect(mockGet).toHaveBeenCalledWith('people/me');
    expect(mockCalls).toEqual(['restart']);
  });

  it('opens a stuck connection again and asks once more', async () => {
    jest.useFakeTimers();
    mockGet.mockReturnValueOnce(new Promise(() => undefined)).mockResolvedValueOnce({});
    const done = refreshFromServer('me');
    await jest.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS);
    await done;
    expect(mockCalls).toEqual(['restart', 'off', 'on']);
    jest.useRealTimers();
  });

  it('rejects when the server stays silent, with the network back on', async () => {
    mockGet.mockRejectedValue(new Error('unavailable'));
    await expect(refreshFromServer('me')).rejects.toThrow('unavailable');
    expect(mockCalls).toEqual(['restart', 'off', 'on']);
  });
});
