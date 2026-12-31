import { act, render } from '@testing-library/react-native';
import * as React from 'react';

import type { ListState, ProjectDoc } from '@/data/types';
import { useAuthStore } from '@/stores/auth';

import { DefaultProjectHost } from './default-project-host';
import { makeProject } from '../__fixtures__/tasks';
import { useDefaultProjectStore } from '../stores/default-project';

let mockPrefs = { prefs: { defaultProject: null as string | null }, loading: false };
let mockProjects: ListState<ProjectDoc>;
let mockCanAdd = true;
let mockOnline = true;
jest.mock('@/features/notifications/data/prefs', () => ({ usePrefs: () => mockPrefs }));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/data/subscribe', () => ({ FIRST_ANSWER_MS: 10_000 }));
jest.mock('@/data', () => ({
  useAllProjects: () => mockProjects,
  useProjectRole: () => ({ permissions: { editTasks: mockCanAdd }, loading: false }),
}));

const now = () => useDefaultProjectStore.getState().value;
const home = makeProject();
const choose = (defaultProject: string | null) => {
  mockPrefs = { prefs: { defaultProject }, loading: false };
};
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  choose('home');
  mockProjects = { data: [home], loading: false, error: null, answered: true };
  mockCanAdd = true;
  mockOnline = true;
  useAuthStore.setState({ pid: 'me' });
});
afterEach(() => jest.useRealTimers());

describe('DefaultProjectHost (KD-101)', () => {
  it('follows the setting, my role and the project; unknown again after sign-out', async () => {
    const view = await render(<DefaultProjectHost />);
    expect(now()).toEqual({ id: 'home', loading: false });
    mockCanAdd = false;
    await view.rerender(<DefaultProjectHost />);
    expect(now()).toEqual({ id: null, loading: false });
    mockCanAdd = true;
    mockProjects = { ...mockProjects, data: [{ ...home, archived: true }] };
    await view.rerender(<DefaultProjectHost />);
    expect(now()).toEqual({ id: null, loading: false });
    // Unarchived: chosen again.
    mockProjects = { ...mockProjects, data: [home] };
    await view.rerender(<DefaultProjectHost />);
    expect(now()).toEqual({ id: 'home', loading: false });
    choose(null);
    await view.rerender(<DefaultProjectHost />);
    expect(now()).toEqual({ id: null, loading: false });
    await view.unmount();
    expect(now()).toEqual({ id: null, loading: true });
  });

  it.each([
    ['online', true, 10_000],
    ['offline', false, 1_500],
  ])('gives up waiting for the setting %s, and still takes a late answer', async (_, on, ms) => {
    mockOnline = on;
    mockPrefs = { prefs: { defaultProject: null }, loading: true };
    const view = await render(<DefaultProjectHost />);
    await wait(ms - 1);
    expect(now().loading).toBe(true);
    await wait(1);
    expect(now()).toEqual({ id: null, loading: false });
    choose('home');
    await view.rerender(<DefaultProjectHost />);
    expect(now()).toEqual({ id: 'home', loading: false });
  });
});
