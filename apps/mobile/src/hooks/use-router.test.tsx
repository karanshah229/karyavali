import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { NewTaskFab } from '@/features/tasks/components/new-task-fab';

import { OPENING_MS, useRouter } from './use-router';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate, replace: mockReplace }),
}));

/** A screen's navigation object: focus can be changed and its 'focus' event fired. */
function fakeScreen() {
  const listeners = new Set<() => void>();
  const nav = {
    focused: true,
    isFocused: () => nav.focused,
    addListener: (_event: 'focus', cb: () => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    /** The screen is in front again (Back). */
    refocus() {
      nav.focused = true;
      listeners.forEach((cb) => cb());
    },
  };
  return nav;
}

function inScreen(nav: ReturnType<typeof fakeScreen>) {
  return function Screen({ children }: { children: React.ReactNode }) {
    return <NavigationContext.Provider value={nav as never}>{children}</NavigationContext.Provider>;
  };
}

/** Lets the "same turn" window close, as between two taps. */
const nextTurn = () => act(async () => {});

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  mockNavigate.mockClear();
  mockReplace.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('useRouter (KD-43: one screen per tap)', () => {
  it('ignores a second push while the first is opening', async () => {
    const nav = fakeScreen();
    const { result } = await renderHook(() => useRouter(), { wrapper: inScreen(nav) });
    result.current.push('/project/new-task');
    await nextTurn();
    result.current.push('/project/new-task');
    result.current.navigate('/profile');
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps ignoring taps while the opened screen covers this one, however long that takes', async () => {
    const nav = fakeScreen();
    const { result } = await renderHook(() => useRouter(), { wrapper: inScreen(nav) });
    result.current.push('/a');
    nav.focused = false;
    await nextTurn();
    await act(() => jest.advanceTimersByTime(OPENING_MS * 5));
    result.current.push('/a');
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('opens again at once when the screen is back in front', async () => {
    const nav = fakeScreen();
    const { result } = await renderHook(() => useRouter(), { wrapper: inScreen(nav) });
    result.current.push('/a');
    nav.focused = false;
    await nextTurn();
    await act(() => nav.refocus());
    result.current.push('/a');
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it('opens again after OPENING_MS if nothing covered the screen', async () => {
    const nav = fakeScreen();
    const { result } = await renderHook(() => useRouter(), { wrapper: inScreen(nav) });
    result.current.navigate('/same-place');
    await nextTurn();
    await act(() => jest.advanceTimersByTime(OPENING_MS));
    result.current.navigate('/same-place');
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('lets calls in the same turn through (one action opening a chain of screens)', async () => {
    const nav = fakeScreen();
    const { result } = await renderHook(() => useRouter(), { wrapper: inScreen(nav) });
    result.current.push('/phone');
    result.current.push('/code');
    expect(mockPush.mock.calls).toEqual([['/phone'], ['/code']]);
  });

  it('guards per screen and leaves replace alone', async () => {
    const a = fakeScreen();
    const b = fakeScreen();
    const ra = await renderHook(() => useRouter(), { wrapper: inScreen(a) });
    const rb = await renderHook(() => useRouter(), { wrapper: inScreen(b) });
    ra.result.current.push('/x');
    await nextTurn();
    rb.result.current.push('/y');
    ra.result.current.replace('/z');
    ra.result.current.replace('/z');
    expect(mockPush.mock.calls).toEqual([['/x'], ['/y']]);
    expect(mockReplace).toHaveBeenCalledTimes(2);
  });
});

describe('New task button (KD-43)', () => {
  it('opens one New task on a double tap', async () => {
    const nav = fakeScreen();
    await render(<NewTaskFab context={{ projectId: 'p1' }} />, { wrapper: inScreen(nav) });
    await fireEvent.press(screen.getByTestId(TestIds.newTask.fab));
    await nextTurn();
    await fireEvent.press(screen.getByTestId(TestIds.newTask.fab));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
