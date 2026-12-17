import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';

import { loadPermission } from '@/features/contacts/data/contacts-service';
import { readPermission } from '@/features/notifications/data/push';
import { useAuthStore } from '@/stores/auth';

import { useSetup } from './use-setup';
import { EMPTY_SETUP } from '../domain/setup';
import { useSetupStore } from '../stores/setup';

jest.mock('@/features/contacts/data/contacts-service', () => ({ loadPermission: jest.fn() }));
jest.mock('@/features/notifications/data/push', () => ({ readPermission: jest.fn() }));

type Status = 'granted' | 'denied' | 'undetermined';

/** What the system says about each permission before anything is asked. */
function device(contacts: Status, notifications: Status, canAskAgain = true) {
  jest.mocked(loadPermission).mockResolvedValue({ status: contacts, canAskAgain, limited: false });
  jest.mocked(readPermission).mockResolvedValue(notifications);
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

async function open() {
  const hook = await renderHook(() => useSetup());
  await settle();
  return hook.result;
}
const answer = (step: 'language' | 'contacts' | 'notifications') =>
  act(async () => useSetupStore.getState().answer(step, 'p1'));

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'p1' });
  useSetupStore.setState({ ...EMPTY_SETUP, settled: false });
});

describe('useSetup (O6, KD-1)', () => {
  it('new account: language, then both permissions, then the app', async () => {
    device('undetermined', 'undetermined');
    useSetupStore.getState().markNewSignUp('p1');
    const result = await open();
    expect(result.current).toEqual({ step: 'language', ready: true });
    await answer('language');
    expect(result.current.step).toBe('contacts');
    await answer('contacts');
    expect(result.current.step).toBe('notifications');
    await answer('notifications');
    expect(result.current.step).toBeNull();
  });

  it('existing account on a new device: permissions only', async () => {
    device('undetermined', 'undetermined');
    expect((await open()).current).toEqual({ step: 'contacts', ready: true });
  });

  it('skips a permission that is already decided', async () => {
    device('granted', 'undetermined');
    expect((await open()).current.step).toBe('notifications');
  });

  it.each([
    ['both allowed', 'granted', 'granted'],
    ['both refused', 'denied', 'denied'],
    // Browsers report no address book as denied, and no push as granted.
    ['a browser without push', 'denied', 'granted'],
  ] as const)('opens the app at once: %s', async (_name, contacts, notifications) => {
    device(contacts, notifications);
    expect((await open()).current.step).toBeNull();
  });

  it('a browser with push gets the notifications slide only', async () => {
    device('denied', 'undetermined');
    expect((await open()).current.step).toBe('notifications');
  });

  it('skips contacts when the system will not show its prompt', async () => {
    device('undetermined', 'granted', false);
    expect((await open()).current.step).toBeNull();
  });

  it('does not read permissions again once the device is done', async () => {
    useSetupStore.setState({ contacts: true, notifications: true });
    expect((await open()).current.step).toBeNull();
    expect(loadPermission).not.toHaveBeenCalled();
    expect(readPermission).not.toHaveBeenCalled();
  });

  it('opens the app when a permission cannot be read', async () => {
    jest.mocked(loadPermission).mockRejectedValue(new Error('no module'));
    jest.mocked(readPermission).mockRejectedValue(new Error('no module'));
    expect((await open()).current.step).toBeNull();
  });

  it('opens the app when a permission never answers', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(loadPermission).mockReturnValue(new Promise(() => undefined));
      jest.mocked(readPermission).mockReturnValue(new Promise(() => undefined));
      const { result } = await renderHook(() => useSetup());
      expect(result.current.ready).toBe(false);
      await act(async () => jest.advanceTimersByTimeAsync(3000));
      expect(result.current.step).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('upgrade from the intro cards (key karyavali.intro)', () => {
  const stored = async (state: object) => {
    await AsyncStorage.setItem('karyavali.intro', JSON.stringify({ state, version: 0 }));
    await useSetupStore.persist.rehydrate();
  };

  it('someone who saw the intro gets the open permission slides once, not the language', async () => {
    device('undetermined', 'undetermined');
    await stored({ pendingFor: null, seen: ['p1'] });
    expect((await open()).current.step).toBe('contacts');
  });

  it('someone who saw the intro and decided both opens the app', async () => {
    device('granted', 'denied');
    await stored({ pendingFor: null, seen: ['p1'] });
    expect((await open()).current.step).toBeNull();
  });

  it('someone who was half-way through the intro starts at the language', async () => {
    device('undetermined', 'undetermined');
    await stored({ pendingFor: 'p1', seen: [] });
    expect((await open()).current.step).toBe('language');
  });
});
