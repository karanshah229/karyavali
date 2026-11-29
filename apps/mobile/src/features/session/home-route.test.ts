import { act, renderHook } from '@testing-library/react-native';

import { useUiStore } from '@/stores/ui';

import { entryTarget, HOME_PATH, pathForTab, shouldRedirect, tabForPath } from './home-route';
import { useTabMemory } from './use-tab-memory';

const mockReplace = jest.fn();
let mockPathname = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPathname,
}));

const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe('home route helpers', () => {
  it('maps tabs to URLs and back', () => {
    expect(pathForTab('my-tasks')).toBe(HOME_PATH);
    expect(pathForTab('projects')).toBe('/projects');
    expect(pathForTab(null)).toBe(HOME_PATH);
    expect(tabForPath('/search')).toBe('search');
    expect(tabForPath('/profile')).toBeNull();
    expect(tabForPath(null)).toBeNull();
  });

  it('opens the last tab, or My Tasks the first time', () => {
    expect(entryTarget(null)).toBe(HOME_PATH);
    expect(entryTarget('projects')).toBe('/projects');
    expect(shouldRedirect('/create-profile', HOME_PATH)).toBe(true);
    expect(shouldRedirect('/search', HOME_PATH)).toBe(true);
    expect(shouldRedirect(HOME_PATH, HOME_PATH)).toBe(false);
    expect(shouldRedirect(null, HOME_PATH)).toBe(false);
  });
});

describe('useTabMemory', () => {
  beforeEach(() => {
    mockReplace.mockClear();
    useUiStore.setState({ lastTab: null });
  });

  it('first launch after sign-up opens My Tasks, even if the redirect landed on Search', async () => {
    mockPathname = '/search';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith(HOME_PATH);
    // The wrong landing tab is not remembered.
    expect(useUiStore.getState().lastTab).toBeNull();
  });

  it('remembers tab switches after arriving', async () => {
    mockPathname = '/';
    const { rerender } = await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(useUiStore.getState().lastTab).toBe('my-tasks');
    mockPathname = '/projects';
    await rerender({});
    await flush();
    expect(useUiStore.getState().lastTab).toBe('projects');
    mockPathname = '/profile/people';
    await rerender({});
    await flush();
    expect(useUiStore.getState().lastTab).toBe('projects');
  });

  it('later launches reopen the last tab', async () => {
    useUiStore.setState({ lastTab: 'search' });
    mockPathname = '/';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/search');
  });

  it('sign-out forgets the tab', () => {
    useUiStore.setState({ lastTab: 'projects' });
    useUiStore.getState().reset();
    expect(useUiStore.getState().lastTab).toBeNull();
  });
});
