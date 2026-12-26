import { act, renderHook } from '@testing-library/react-native';

import { useLocaleStore } from '@/i18n';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';

import { captureEntryLink, dropEntryLink, resetEntryLinkForTests } from './entry-link';
import { entryTarget, HOME_PATH, pathForTab, shouldRedirect, tabForPath } from './home-route';
import { useLaunch } from './launch';
import { useTabMemory } from './use-tab-memory';

const mockReplace = jest.fn();
const mockNavigate = jest.fn();
let mockPathname = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, navigate: mockNavigate }),
  usePathname: () => mockPathname,
}));

const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe('home route helpers', () => {
  it('maps tabs to URLs and back', () => {
    expect(pathForTab('my-tasks')).toBe(HOME_PATH);
    expect(pathForTab('projects')).toBe('/projects');
    expect(pathForTab(null)).toBe(HOME_PATH);
    expect(tabForPath('/search')).toBe('search');
    // Settings is a tab (D3): remembered, so a language change (D16) re-mounts onto it.
    expect(tabForPath('/profile')).toBe('settings');
    expect(pathForTab('settings')).toBe('/profile');
    expect(tabForPath('/profile/language')).toBeNull();
    expect(tabForPath(null)).toBeNull();
  });

  it('opens the last tab, or My Tasks the first time', () => {
    expect(entryTarget(null)).toBe(HOME_PATH);
    expect(entryTarget('projects')).toBe('/projects');
    expect(entryTarget('projects', '/profile/appearance')).toBe('/profile/appearance');
    expect(entryTarget('projects', null)).toBe('/projects');
    expect(shouldRedirect('/create-profile', HOME_PATH)).toBe(true);
    expect(shouldRedirect('/search', HOME_PATH)).toBe(true);
    expect(shouldRedirect(HOME_PATH, HOME_PATH)).toBe(false);
    expect(shouldRedirect(null, HOME_PATH)).toBe(false);
  });
});

describe('useTabMemory', () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockNavigate.mockClear();
    resetEntryLinkForTests();
    useUiStore.setState({ lastTab: null });
  });

  it('a cold-start deep link opens instead of the last tab, once', async () => {
    useUiStore.setState({ lastTab: 'projects' });
    captureEntryLink(async () => 'karyavali:///profile/appearance');
    mockPathname = '/';
    const { rerender } = await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/profile/appearance');
    mockPathname = '/profile/appearance';
    await rerender({});
    await flush();
    // Not a tab root: the last tab is kept.
    expect(useUiStore.getState().lastTab).toBe('projects');

    // The next shell entry (e.g. after sign-out and sign-in) does not reopen the link.
    mockReplace.mockClear();
    mockPathname = '/';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/projects');
  });

  it('a link from a signed-out launch is dropped: the shell opens as usual after sign-in', async () => {
    captureEntryLink(async () => 'karyavali:///profile/appearance');
    dropEntryLink();
    mockPathname = '/';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).not.toHaveBeenCalled();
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

  it('reopens Settings (e.g. after a language change) without stacking a second P1', async () => {
    useUiStore.setState({ lastTab: 'settings' });
    mockPathname = '/';
    const { rerender } = await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/profile');
    mockPathname = '/profile';
    await rerender({});
    await flush();
    expect(useUiStore.getState().lastTab).toBe('settings');
  });

  it('a language change re-mounts the shell where it was: no redirect (D16)', async () => {
    useUiStore.setState({ lastTab: 'my-tasks' });
    useLocaleStore.setState({ locale: 'en' });
    mockPathname = '/';
    await renderHook(() => useTabMemory());
    await flush();
    mockReplace.mockClear();
    mockNavigate.mockClear();
    // P14 Language picks French: the screens re-mount on its URL.
    useLocaleStore.setState({ locale: 'fr' });
    mockPathname = '/profile/language';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useUiStore.getState().lastTab).toBe('my-tasks');
    useLocaleStore.setState({ locale: 'en' });
  });

  it('a new person who picks a language in first-time setup still starts on My Tasks', async () => {
    useLocaleStore.setState({ locale: 'en' });
    useAuthStore.setState({ pid: 'p1' });
    mockPathname = '/';
    const { unmount } = await renderHook(() => useTabMemory());
    await flush();
    await unmount();
    mockReplace.mockClear();
    useUiStore.setState({ lastTab: null });
    useAuthStore.setState({ pid: 'p2' });
    useLocaleStore.setState({ locale: 'hi' });
    mockPathname = '/search';
    await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith(HOME_PATH);
    useLocaleStore.setState({ locale: 'en' });
    useAuthStore.setState({ pid: null });
  });

  it('KD-82: the screens are built only once the last tab is chosen', async () => {
    useAuthStore.setState({ pid: 'p3' });
    useLaunch.setState({ firstScreenReady: false });
    useUiStore.setState({ lastTab: 'projects' });
    mockPathname = '/';
    const { result, rerender } = await renderHook(() => useTabMemory());
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/projects');
    expect(result.current).toBe(false);
    expect(useLaunch.getState().firstScreenReady).toBe(false);
    mockPathname = '/projects';
    await rerender({});
    await flush();
    expect(result.current).toBe(true);
    expect(useLaunch.getState().firstScreenReady).toBe(true);
    // Another tab, or a task: the screens stay.
    mockPathname = '/inbox';
    await rerender({});
    expect(result.current).toBe(true);
    mockPathname = '/project/p1';
    await rerender({});
    expect(result.current).toBe(true);
    expect(useUiStore.getState().lastTab).toBe('inbox');
    useAuthStore.setState({ pid: null });
  });

  it('a link opens over the tabs, so they are built first', async () => {
    resetEntryLinkForTests();
    captureEntryLink(async () => 'karyavali:///project/p1');
    mockPathname = '/';
    const { result } = await renderHook(() => useTabMemory());
    await flush();
    expect(result.current).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/project/p1');
  });

  it('sign-out forgets the tab', () => {
    useUiStore.setState({ lastTab: 'projects' });
    useUiStore.getState().reset();
    expect(useUiStore.getState().lastTab).toBeNull();
  });
});
