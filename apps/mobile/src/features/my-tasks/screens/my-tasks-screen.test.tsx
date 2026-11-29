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
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@shopify/flash-list', () =>
  require('@/features/tasks/__fixtures__/stubs').flashListStub(),
);
jest.mock('@/components/navigation/profile-button', () => ({ ProfileButton: () => null }));
jest.mock('@/features/quick-add', () => ({
  openQuickAdd: (...args: unknown[]) => mockOpenQuickAdd(...args),
  QuickAddFab: () => null,
}));
jest.mock('@/data', () => ({
  useMyTasks: jest.fn(),
  useAllProjects: jest.fn(),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
  toggleComplete: jest.fn(),
}));

const m = data as jest.Mocked<typeof data>;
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
    expect(m.toggleComplete).toHaveBeenCalledWith(project, task);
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

  it('changes grouping from the view options menu', async () => {
    setup([makeTask({ id: 'b', title: 'Water plants' })]);
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.viewOptions));
    await fireEvent.press(screen.getByText('By project'));
    expect(useMyTasksOptions.getState().group).toBe('project');
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
  });
});
