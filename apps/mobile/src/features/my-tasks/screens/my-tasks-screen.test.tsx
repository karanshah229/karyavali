/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { MyTasksScreen } from './my-tasks-screen';
import { DEFAULT_OPTIONS } from '../domain/sections';
import { useMyTasksOptions } from '../stores/my-tasks-options';

const mockPush = jest.fn();
const mockOpenQuickAdd = jest.fn();
// Menu follow-ups normally wait for the sheet's close animation; run them at once in tests.
jest.mock('@/data/saved-filters', () => ({
  useSavedFilters: () => ({ all: [], place: [], loading: false }),
  createSavedFilter: jest.fn(),
  renameSavedFilterDoc: jest.fn(),
  updateSavedFilterDoc: jest.fn(),
  deleteSavedFilter: jest.fn(),
}));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/features/inbox/components/welcome-card', () => ({ WelcomeCard: () => null }));
jest.mock('@/components/navigation/profile-button', () => ({ ProfileButton: () => null }));
jest.mock('@/features/quick-add', () => ({
  openQuickAdd: (...args: unknown[]) => mockOpenQuickAdd(...args),
  QuickAddFab: () => null,
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    get: (id: string) => ({
      personId: id,
      name: id,
      avatarUrl: null,
      dormant: false,
      phoneE164: null,
    }),
    nameOf: (id: string) => id,
  }),
}));
jest.mock('@/data', () => ({
  useMyTasks: jest.fn(),
  useAllProjects: jest.fn(),
  useProjectCards: jest.fn(() => ({ data: [], loading: false, error: null })),
  projectCardAsProject: jest.fn(),
  markPartDone: jest.fn(),
  markPartNotDone: jest.fn(),
  setStatus: jest.fn(),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
  toggleComplete: jest.fn(),
}));

const m = data as jest.Mocked<typeof data>;

type JsonNode = { props?: { testID?: unknown }; children?: (JsonNode | string)[] | null };

/** testIDs of the rendered host tree, depth-first (= on-screen order). */
function testIdsInOrder(node: unknown): string[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(testIdsInOrder);
  const n = node as JsonNode;
  const own = typeof n.props?.testID === 'string' ? [n.props.testID] : [];
  return [...own, ...(n.children ?? []).flatMap(testIdsInOrder)];
}
const project = makeProject();

function setup(tasks: ReturnType<typeof makeTask>[], loading = false) {
  m.useMyTasks.mockReturnValue({ data: tasks, loading, error: null });
  m.useAllProjects.mockReturnValue({ data: [project], loading: false, error: null });
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useMyTasksOptions.setState(DEFAULT_OPTIONS);
});

describe('MyTasksScreen (T1)', () => {
  it('shows the first-run empty state with "Add your first task"', async () => {
    setup([]);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasks.emptyTitle)).toHaveTextContent('Add your first task');
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.addFirstTask));
    expect(mockOpenQuickAdd).toHaveBeenCalled();
  });

  it('shows a skeleton on first load', async () => {
    setup([], true);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasksList.skeleton)).toBeOnTheScreen();
  });

  it('lists tasks in sections with the project name on rows', async () => {
    setup([
      makeTask({ id: 'a', title: 'Pay rent', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) }),
      makeTask({ id: 'b', title: 'Water plants' }),
    ]);
    await render(<MyTasksScreen />);
    expect(screen.getByText('Overdue · 1')).toBeOnTheScreen();
    expect(screen.getByText('No due date · 1')).toBeOnTheScreen();
    expect(
      screen.getByLabelText(/^Pay rent\. HOME-12\. To do\. Due date: .*, overdue\. Home setup$/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.row('b')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/project/[projectId]/task/[taskId]',
      params: { projectId: 'home', taskId: 'b' },
    });
  });

  it('completes from the circle and keeps the row for a moment', async () => {
    jest.useFakeTimers();
    const task = makeTask({ id: 'b', title: 'Water plants' });
    setup([task]);
    const view = await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.taskRow.circle('b')));
    expect(m.toggleComplete).toHaveBeenCalledWith(project, task, [], false);
    // The data layer now reports it done; it lingers checked for 1.5 s.
    setup([makeTask({ id: 'b', title: 'Water plants', statusCategory: 'done' })]);
    await view.rerender(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.taskRow.circle('b'))).toBeChecked();
    expect(screen.getByText('No due date · 1')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(1600);
    });
    expect(screen.getByText('All done')).toBeOnTheScreen();
    jest.useRealTimers();
  });

  it('starts with the Overdue header bound to the overdue task (e2e bug)', async () => {
    setup([
      makeTask({ id: 'late', title: 'Pay rent', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) }),
      makeTask({ id: 'up1', title: 'Later one', dueAt: ts(new Date(2099, 0, 1, 12).getTime()) }),
      makeTask({ id: 'up2', title: 'Later two', dueAt: ts(new Date(2099, 0, 2, 12).getTime()) }),
    ]);
    await render(<MyTasksScreen />);
    // Headers and rows in render order: each header comes right before its own rows.
    const order = testIdsInOrder(screen.toJSON()).filter((id) =>
      /^my-tasks.(section|row)-/.test(id),
    );
    expect(order).toEqual([
      TestIds.myTasksList.section('overdue'),
      TestIds.myTasksList.row('late'),
      TestIds.myTasksList.section('upcoming'),
      TestIds.myTasksList.row('up1'),
      TestIds.myTasksList.row('up2'),
    ]);
    expect(screen.getByText('Overdue · 1')).toBeOnTheScreen();
    expect(screen.getAllByText('Upcoming · 2')).toHaveLength(1);
  });

  it('hides tasks of archived projects', async () => {
    m.useMyTasks.mockReturnValue({
      data: [
        makeTask({ id: 'keep', title: 'Visible task' }),
        makeTask({ id: 'gone', projectId: 'old', title: 'Archived project task' }),
      ],
      loading: false,
      error: null,
    });
    m.useAllProjects.mockReturnValue({
      data: [project, makeProject({ id: 'old', name: 'Old trip', archived: true })],
      loading: false,
      error: null,
    });
    await render(<MyTasksScreen />);
    expect(screen.getByText('Visible task')).toBeOnTheScreen();
    expect(screen.queryByText('Archived project task')).toBeNull();
  });

  it('shows the first-run state when every task is in an archived project', async () => {
    m.useMyTasks.mockReturnValue({
      data: [makeTask({ id: 'gone', projectId: 'old' })],
      loading: false,
      error: null,
    });
    m.useAllProjects.mockReturnValue({
      data: [makeProject({ id: 'old', archived: true })],
      loading: false,
      error: null,
    });
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasks.emptyTitle)).toHaveTextContent('Add your first task');
  });

  it('changes grouping from the view options menu', async () => {
    setup([makeTask({ id: 'b', title: 'Water plants' })]);
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.viewOptions));
    await fireEvent.press(screen.getByText('By project'));
    expect(useMyTasksOptions.getState().group).toBe('project');
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
  });
});
