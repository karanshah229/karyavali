/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import type { SharedProject } from '@/data';
import { DEFAULT_FILTERS } from '@/data/board';
import { toTaskDoc } from '@/data/mappers';
import { makeProject } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { ProjectScreen } from './project-screen';
import { useBoardPrefs } from '../stores/board-prefs';

/**
 * J3 as a Viewer (12.1, D7/D8): no way to add a task (no "+", no "+ Add task"), while the
 * Owner sees them. Data hooks are stubbed; the views are the real ones.
 */
let mockRole: 'owner' | 'member' | 'viewer' = 'viewer';
const mockProject = makeProject({ id: 'home', ownerId: 'amit', memberIds: ['amit', 'me'] });
const mockTasks = [
  toTaskDoc('home', 't1', { title: 'Buy router', columnId: 'todo', order: 'a0', number: 1 }),
];

// No native Firebase in Jest: every export is a no-op (the data hooks used here are stubbed).
function mockNoNative() {
  return new Proxy(
    {},
    { get: (_t, key) => (key === '__esModule' ? true : jest.fn(() => () => undefined)) },
  );
}
jest.mock('@react-native-firebase/firestore', () => mockNoNative());
jest.mock('@react-native-firebase/app', () => mockNoNative());
jest.mock('@react-native-firebase/functions', () => mockNoNative());
jest.mock('@react-native-firebase/storage', () => mockNoNative());
jest.mock('@react-native-firebase/database', () => mockNoNative());
jest.mock('@react-native-firebase/auth', () => mockNoNative());
jest.mock('@react-native-firebase/messaging', () => mockNoNative());

// Animation and gesture natives: plain stand-ins (as in m3-components.test.tsx).
jest.mock('expo-haptics', () => new Proxy({}, { get: () => jest.fn(() => Promise.resolve()) }));
jest.mock('expo-localization', () => ({ getCalendars: () => [{ firstWeekday: 2 }] }));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
  runOnJS: (fn: unknown) => fn,
}));
jest.mock('react-native-reanimated', () => {
  const { View, ScrollView, FlatList } = require('react-native');
  const value = <T,>(v: T) => ({ get: () => v, set: () => undefined, value: v });
  const known: Record<string, unknown> = {
    __esModule: true,
    default: { View, ScrollView, FlatList, createAnimatedComponent: (c: unknown) => c },
    View,
    ScrollView,
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    useAnimatedScrollHandler: () => () => undefined,
    useAnimatedRef: () => ({ current: null }),
    useDerivedValue: (fn: () => unknown) => value(fn()),
    measure: () => null,
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    runOnJS: (fn: unknown) => fn,
  };
  return new Proxy(known, { get: (t, k: string) => (k in t ? t[k] : () => undefined) });
});
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain }) as Record<
    string,
    unknown
  >;
  return {
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: new Proxy({}, { get: () => () => chain }),
  };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ projectId: 'home' }),
  Stack: {
    Screen: (props: { options?: { title?: string } }) => {
      mockScreenTitles.push(props.options?.title);
      return require('@/features/tasks/__fixtures__/stubs').StackScreenStub(props);
    },
  },
}));
const mockScreenTitles: (string | undefined)[] = [];
let mockTasksState: unknown = null;
let mockShared: SharedProject = { project: null, tasks: [], member: true, loading: false };
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/data', () => {
  const actual = jest.requireActual('@/data');
  const { projectPermissions } = jest.requireActual('@karyavali/shared');
  return {
    ...actual,
    useSharedProject: () => mockShared,
    useProject: () => ({ data: mockProject, loading: false, missing: false, error: null }),
    useAllProjects: () => ({ data: [mockProject], loading: false, error: null }),
    useBoardTasks: () => mockTasksState ?? { data: mockTasks, loading: false, error: null },
    usePinLookup: () => ({ projects: new Set(), tasks: new Set(), pins: [] }),
    useProjectRole: () => ({
      role: mockRole,
      permissions: projectPermissions(mockRole),
      loading: false,
    }),
  };
});
// KD-49 Nudge everyone: no toasts or callables here (the hook has its own tests).
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('@/features/tasks/data/nudge', () => ({
  useProjectNudgeState: () => null,
  useNudgedTodayTaskIds: () => new Set(),
  useNudgedTaskIds: () => new Set(),
  sendProjectNudge: jest.fn(),
}));
jest.mock('@/data/saved-filters', () => ({
  ...jest.requireActual('@/data/saved-filters'),
  useSavedFilters: () => ({ all: [], place: [], loading: false, error: null }),
  moveSavedFilterDoc: jest.fn(),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    get: (id: string) => ({ personId: id, name: id, avatarUrl: null, dormant: false }),
    nameOf: (id: string) => id,
  }),
}));

const addEntries = [
  TestIds.project.fab,
  TestIds.board.addTask('todo'),
  TestIds.board.addFirstTask,
  TestIds.project.emptyAddTask,
];

beforeEach(() => {
  useAuthStore.setState({ pid: 'me' });
});

describe.each(['list', 'board', 'table', 'calendar'] as const)('ProjectScreen %s view', (view) => {
  beforeEach(() => {
    useBoardPrefs.getState().setView('home', view);
  });

  it('shows no add-task entry to a Viewer', async () => {
    mockRole = 'viewer';
    await render(<ProjectScreen />);
    for (const id of addEntries) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByText(/Add task/)).toBeNull();
  });

  it('shows the "+" to a Member', async () => {
    mockRole = 'member';
    await render(<ProjectScreen />);
    expect(screen.getByTestId(TestIds.project.fab)).toBeOnTheScreen();
    // The views' own "+ Add task" entries render too (Calendar shows its one per selected day).
    if (view !== 'calendar') expect(screen.getAllByText(/Add task/).length).toBeGreaterThan(0);
  });
});

describe.each(['board', 'swimlanes'] as const)('KD-57: selecting, %s view', (view) => {
  beforeEach(() => {
    mockRole = 'member';
    useBoardPrefs.getState().setView('home', view);
  });
  afterEach(() => useBoardPrefs.getState().resetFilters('home'));

  it('the bar is all there is in the place of the search row, so nothing below moves', async () => {
    await render(<ProjectScreen />);
    const place = screen.getByTestId(TestIds.project.subHeader);
    expect(place.children.length).toBe(1);
    await fireEvent.press(screen.getByTestId(TestIds.bulk.selectButton('project')));
    expect(screen.getByTestId(TestIds.bulk.bar)).toBeOnTheScreen();
    expect(place.children.length).toBe(1);
  });

  it('keeps the "sorted by" note under the bar', async () => {
    useBoardPrefs.getState().setFilters('home', { ...DEFAULT_FILTERS, sort: 'dueAt' });
    await render(<ProjectScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.bulk.selectButton('project')));
    expect(screen.getByTestId(TestIds.project.sortedNote)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.project.subHeader).children.length).toBe(2);
  });
});

describe.each(['list', 'board', 'table'] as const)('KD-66: no tasks here yet, %s view', (view) => {
  const nextNumber = mockProject.nextNumber;
  beforeEach(() => {
    mockRole = 'member';
    useBoardPrefs.getState().setView('home', view);
    mockTasksState = { data: [], loading: false, error: null, unconfirmed: true };
  });
  afterEach(() => {
    mockTasksState = null;
    mockProject.nextNumber = nextNumber;
  });

  it('shows the tasks as loading until the server has answered', async () => {
    mockProject.nextNumber = 4;
    const ui = await render(<ProjectScreen />);
    expect(screen.getByTestId(TestIds.project.tasksSkeleton)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.project.emptyTitle)).toBeNull();
    expect(screen.queryByTestId(TestIds.board.addFirstTask)).toBeNull();
    mockTasksState = { data: [], loading: false, error: null };
    await ui.rerender(<ProjectScreen />);
    expect(screen.queryByTestId(TestIds.project.tasksSkeleton)).toBeNull();
  });

  it('a new project does not wait: it has never had a task', async () => {
    mockProject.nextNumber = 1;
    await render(<ProjectScreen />);
    expect(screen.queryByTestId(TestIds.project.tasksSkeleton)).toBeNull();
  });
});

describe('KD-79: a project I only have tasks in', () => {
  const task = (id: string, patch: object) =>
    toTaskDoc('home', id, { title: id, columnId: 'todo', order: 'a0', number: 2, ...patch });
  const shared: SharedProject = {
    project: mockProject,
    member: false,
    loading: false,
    tasks: [
      task('Plan trip', { assigneeIds: ['me'], number: 1 }),
      task('Book train', { parentId: 'Plan trip', inheritedIds: ['me'], assigneeIds: ['amit'] }),
    ],
  };
  beforeEach(() => {
    mockShared = shared;
    // Whatever was chosen before, it is a list.
    useBoardPrefs.getState().setView('home', 'board');
  });
  afterEach(() => {
    mockShared = { project: null, tasks: [], member: true, loading: false };
  });

  it('lists those tasks and their subtasks, and nothing for members', async () => {
    await render(<ProjectScreen />);
    expect(screen.getByTestId(TestIds.project.sharedList)).toBeOnTheScreen();
    expect(screen.getByText(/^Subtask of .* Plan trip$/)).toBeOnTheScreen();
    expect(screen.queryByText('Buy router')).toBeNull();
    for (const id of [
      ...addEntries,
      TestIds.project.moreButton,
      TestIds.memberEntry.projectFacepile,
    ])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId(TestIds.listView.circle('Plan trip'))).toBeEnabled();
    expect(screen.getByTestId(TestIds.listView.circle('Book train'))).toBeDisabled();
  });

  it('says so when the last task is taken away, and opens in full once I am a member', async () => {
    const ui = await render(<ProjectScreen />);
    mockShared = { ...shared, project: null, tasks: [] };
    await ui.rerender(<ProjectScreen />);
    expect(screen.getByTestId(TestIds.project.unavailable)).toBeOnTheScreen();
    mockRole = 'member';
    mockShared = { ...mockShared, member: true };
    await ui.rerender(<ProjectScreen />);
    expect(screen.getByTestId(TestIds.project.fab)).toBeOnTheScreen();
  });
});

// Tour 2026-12-13: a project ready on the first render got a non-empty native title, and
// react-native-screens (Android) then used the wider title inset (header shifted right).
it('keeps the native header title empty (the name is drawn by headerTitle)', async () => {
  mockRole = 'member';
  mockScreenTitles.length = 0;
  await render(<ProjectScreen />);
  expect(mockScreenTitles.length).toBeGreaterThan(0);
  expect(new Set(mockScreenTitles)).toEqual(new Set(['']));
});
