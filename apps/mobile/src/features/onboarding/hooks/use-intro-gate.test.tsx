import { act, renderHook } from '@testing-library/react-native';

import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';

import { useIntroGate } from './use-intro-gate';
import { useIntroStore } from '../stores/intro';

const mockPush = jest.fn();
let mockPathname = '/';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/';
  useAuthStore.setState({ pid: 'p1' });
  useUiStore.setState({ lastTab: null });
  useIntroStore.setState({ pendingFor: null, seen: [] });
});

describe('useIntroGate (D18)', () => {
  it('opens the intro once after a new sign-up', async () => {
    useIntroStore.getState().markNewSignUp('p1');
    const { rerender } = await renderHook(() => useIntroGate());
    await settle();
    expect(mockPush).toHaveBeenCalledWith('/intro');
    await rerender({});
    await settle();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('does nothing for an existing user', async () => {
    await renderHook(() => useIntroGate());
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('waits until the shell has landed on its entry tab', async () => {
    useIntroStore.getState().markNewSignUp('p1');
    mockPathname = '/search';
    const { rerender } = await renderHook(() => useIntroGate());
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
    mockPathname = '/';
    await rerender({});
    await settle();
    expect(mockPush).toHaveBeenCalledWith('/intro');
  });

  it('does not open for another person signed in on this phone', async () => {
    useIntroStore.getState().markNewSignUp('p2');
    await renderHook(() => useIntroGate());
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
