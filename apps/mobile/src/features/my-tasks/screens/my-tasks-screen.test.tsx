/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';

import { searchFilterBarTestIDs } from '@/components/search-filter-bar';
import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { makeProject, makeTask as makeAnyTask, ts } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { MyTasksScreen } from './my-tasks-screen';
import { DEFAULT_OPTIONS } from '../domain/sections';
import { useMyTasksOptions } from '../stores/my-tasks-options';

/** Assigned to me, as My Tasks shows no others outside my Personal project (KD-99). */
const makeTask = (patch: Parameters<typeof makeAnyTask>[0] = {}) =>
  makeAnyTask({ assigneeIds: ['me'], ...patch });

const mockPush = jest.fn();
// Menu follow-ups normally wait for the sheet's close animation; run them at once in tests.
const mockSaved = { all: [] as unknown[], place: [] as unknown[], loading: false };
const mockMove = jest.fn();
const mockErrors = { errors: [] };
jest.mock('@/features/members/components/people-picker', () => ({ PeoplePicker: () => null }));
jest.mock('@/features/members/data/invites', () => ({}));
jest.mock('@/data/saved-filters', () => ({
  useSavedFilters: () => mockSaved,
  moveSavedFilterDoc: (...args: unknown[]) => mockMove(...args),
  createSavedFilter: jest.fn(),
  renameSavedFilterDoc: jest.fn(),
  updateSavedFilterDoc: jest.fn(),
  deleteSavedFilter: jest.fn(),
}));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock(
  'react-native-reanimated',
  () => require('@/features/tasks/__fixtures__/stubs').reanimatedStub,
);
jest.mock(
  'react-native-gesture-handler',
  () => require('@/features/tasks/__fixtures__/stubs').gestureHandlerStub,
);
jest.mock(
  'react-native-worklets',
  () => require('@/features/tasks/__fixtures__/stubs').workletsStub,
);
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/features/inbox/components/welcome-card', () => ({ WelcomeCard: () => null }));
jest.mock('@/features/tasks/components/new-task-fab', () => ({ NewTaskFab: () => null }));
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
jest.mock('@/features/bulk/data/bulk-write', () => ({ startBulkChange: jest.fn() }));
jest.mock('@/features/bulk/data/bulk-pins', () => ({ pinMany: jest.fn() }));
jest.mock('@/features/bulk/data/bulk-jobs', () => ({}));
jest.mock('@/features/bulk/hooks/use-bulk-move', () => ({
  useBulkMove: () => ({ allowed: false, pick: jest.fn(), element: null }),
}));
jest.mock('@/features/bulk/hooks/use-bulk-share', () => ({
  useBulkShare: () => ({ allowed: false, open: jest.fn(), element: null }),
}));
jest.mock('@/features/bulk/hooks/use-bulk-export', () => ({
  useBulkExport: () => ({ allowed: false, open: jest.fn(), element: null }),
}));
jest.mock('@/features/bulk/hooks/use-bulk-copy', () => ({
  useBulkCopy: () => ({ allowed: false, open: jest.fn(), element: null }),
}));
jest.mock('@/features/bulk/hooks/use-bulk-link', () => ({
  useBulkLink: () => ({ allowed: false, pick: jest.fn(), element: null }),
}));
jest.mock('@/features/tasks/data/nudge', () => ({ useNudgedTaskIds: () => new Set() }));
jest.mock('@/data/members', () => ({ useMyRoles: () => new Map([['home', 'owner']]) }));
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: () => null,
  ActionSheet: require('@/features/tasks/__fixtures__/stubs').ActionSheetStub,
}));
jest.mock('@/data', () => ({
  useMyTasks: jest.fn(),
  useTasksWaitingForMe: jest.fn(() => ({ data: [], loading: false, error: null })),
  useAllProjects: jest.fn(),
  useProjectCards: jest.fn(() => ({ data: [], loading: false, error: null })),
  useProjectRole: jest.fn(),
  useWriteErrors: (pick: (s: object) => unknown) => pick(mockErrors),
  projectCardAsProject: jest.fn((card) => card),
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

const roleOf = (role: 'member' | 'viewer') =>
  ({ role, permissions: { editTasks: role !== 'viewer' }, loading: false }) as ReturnType<
    typeof data.useProjectRole
  >;

function setup(tasks: ReturnType<typeof makeTask>[], loading = false) {
  m.useMyTasks.mockReturnValue({ data: tasks, loading, error: null });
  m.useAllProjects.mockReturnValue({ data: [project], loading: false, error: null });
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useMyTasksOptions.setState({
    ...DEFAULT_OPTIONS,
    collapsed: {},
    picks: {},
    views: {},
    tables: {},
  });
  m.useProjectCards.mockReturnValue({ data: [], loading: false, error: null });
  m.useProjectRole.mockReturnValue(roleOf('member'));
  mockSaved.all = [];
  mockSaved.place = [];
});

describe('Waiting for my approval (KD-91)', () => {
  const finished = {
    assigneeIds: ['amit'],
    completion: { mode: 'any' as const, doneBy: { amit: ts(1) } },
  };
  const ask = (tasks: ReturnType<typeof makeTask>[], approver = 'me') => {
    setup([makeTask({ id: 'mine', title: 'Mine' })]);
    m.useAllProjects.mockReturnValue({
      data: [{ ...project, approver, memberIds: ['me', 'amit'] }],
      loading: false,
      error: null,
    });
    m.useTasksWaitingForMe.mockReturnValue({ data: tasks, loading: false, error: null });
  };

  it('is listened to only when it is chosen, and shows what I can approve', async () => {
    ask([
      makeTask({ id: 'w', title: 'Paint', ...finished }),
      // The Function has not caught up: approved, and sent back.
      makeTask({ id: 'x', title: 'Approved', ...finished, statusCategory: 'done' }),
      makeTask({ id: 'y', title: 'Sent back', assigneeIds: ['amit'] }),
    ]);
    const view = await render(<MyTasksScreen />);
    expect(m.useTasksWaitingForMe).toHaveBeenLastCalledWith(false);
    expect(screen.getByText('Mine')).toBeOnTheScreen();
    await act(async () => useMyTasksOptions.getState().set('me', { show: 'to_approve' }));
    await view.rerender(<MyTasksScreen />);
    expect(m.useTasksWaitingForMe).toHaveBeenLastCalledWith(true);
    expect(screen.getByText('Paint')).toBeOnTheScreen();
    for (const gone of ['Mine', 'Approved', 'Sent back'])
      expect(screen.queryByText(gone)).toBeNull();
  });

  it('does not say that nothing waits before the answer is known', async () => {
    ask([]);
    m.useTasksWaitingForMe.mockReturnValue({
      data: [],
      loading: false,
      error: null,
      unconfirmed: true,
    });
    useMyTasksOptions.setState({ show: 'to_approve' });
    await render(<MyTasksScreen />);
    expect(screen.queryByText('Nothing is waiting for your approval.')).toBeNull();
  });

  it('can be reached without tasks of my own, in a project with other people', async () => {
    ask([]);
    m.useMyTasks.mockReturnValue({ data: [], loading: false, error: null });
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasks.emptyTitle)).toBeOnTheScreen();
    expect(screen.getByTestId(searchFilterBarTestIDs('my-tasks').filter)).toBeOnTheScreen();
  });

  it('says so when nothing waits, and keeps the filter in reach', async () => {
    ask([]);
    useMyTasksOptions.setState({ show: 'to_approve' });
    await render(<MyTasksScreen />);
    expect(screen.getByText('Nothing is waiting for your approval.')).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.myTasks.emptyTitle)).toBeNull();
    expect(screen.getByTestId(searchFilterBarTestIDs('my-tasks').filter)).toBeOnTheScreen();
  });
});

describe('MyTasksScreen (T1)', () => {
  it('shows the first-run empty state with "Add your first task"', async () => {
    setup([]);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasks.emptyTitle)).toHaveTextContent('Add your first task');
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.addFirstTask));
    // D7/D8: opens T3 as a new-task draft (the Personal project, named on the Project row, KD-2).
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/project/new-task', params: {} });
  });

  it('shows a skeleton on first load', async () => {
    setup([], true);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasksList.skeleton)).toBeOnTheScreen();
  });

  it('keeps the skeleton while only completed tasks are there', async () => {
    setup([makeTask({ id: 'd', statusCategory: 'done', updatedAt: ts(Date.now()) })], true);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasksList.skeleton)).toBeOnTheScreen();
    expect(screen.queryByText(/^Completed today/)).toBeNull();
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
      screen.getByLabelText(/^Pay rent\. HOME-12\. To do\. Due date: .*, overdue\. .*Home setup/),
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

  it('says nothing about completed when the approver is asked (KD-94)', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    m.useMyTasks.mockReturnValue({
      data: [makeTask({ id: 'b', title: 'Water plants', assigneeIds: ['me'] })],
      loading: false,
      error: null,
    });
    m.useAllProjects.mockReturnValue({
      data: [makeProject({ approver: 'raj', memberIds: ['me', 'raj'] })],
      loading: false,
      error: null,
    });
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.taskRow.circle('b')));
    expect(m.toggleComplete).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalledWith('Completed');
  });

  it('selects by holding; then a tap ticks and nothing opens or completes (KD-48)', async () => {
    setup([
      makeTask({ id: 'a', title: 'Pay rent', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) }),
      makeTask({ id: 'b', title: 'Water plants' }),
    ]);
    await render(<MyTasksScreen />);
    await fireEvent(screen.getByTestId(TestIds.myTasksList.row('a')), 'longPress');
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('1 selected');
    expect(screen.queryByTestId(TestIds.taskRow.circle('b'))).toBeNull();
    expect(screen.getByTestId(TestIds.myTasksList.row('a'))).toBeChecked();
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.row('b')));
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('2 selected');
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.row('a')));
    await fireEvent.press(screen.getByTestId(TestIds.bulk.selectAllIn('overdue')));
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('2 selected');
    expect(mockPush).not.toHaveBeenCalled();
    expect(m.toggleComplete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.bulk.stop));
    expect(screen.queryByTestId(TestIds.bulk.bar)).toBeNull();
    expect(screen.getByTestId(searchFilterBarTestIDs('my-tasks').input)).toBeOnTheScreen();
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

  it('shows the date on the right and the search, filter and sort bar (F-4c)', async () => {
    setup([makeTask({ id: 'b', title: 'Water plants' })]);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasksList.date)).toBeOnTheScreen();
    expect(screen.getByLabelText('Search in My Tasks')).toBeOnTheScreen();
    expect(screen.getByLabelText('Filter')).toBeOnTheScreen();
    expect(screen.getByLabelText('Sort')).toBeOnTheScreen();
  });

  it('searches by title and by task id (F-4c)', async () => {
    setup([
      makeTask({ id: 'a', number: 12, title: 'Pay rent' }),
      makeTask({ id: 'b', number: 13, title: 'Water plants' }),
    ]);
    await render(<MyTasksScreen />);
    const input = screen.getByTestId(searchFilterBarTestIDs('my-tasks').input);
    await fireEvent.changeText(input, 'water');
    expect(screen.getByText('Water plants')).toBeOnTheScreen();
    expect(screen.queryByText('Pay rent')).toBeNull();
    await fireEvent.changeText(input, 'home-12');
    expect(screen.getByText('Pay rent')).toBeOnTheScreen();
    expect(screen.queryByText('Water plants')).toBeNull();
    await fireEvent.changeText(input, 'nothing like this');
    expect(screen.getByTestId(TestIds.myTasksList.noMatch)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Clear search'));
    expect(screen.getByText('Pay rent')).toBeOnTheScreen();
  });

  it('changes grouping and sort from the sort sheet (F-4b)', async () => {
    setup([makeTask({ id: 'b', title: 'Water plants' })]);
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(searchFilterBarTestIDs('my-tasks').sort));
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.groupBy('project')));
    expect(useMyTasksOptions.getState().group).toBe('project');
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.sortBy('priority')));
    expect(useMyTasksOptions.getState().sort).toBe('priority');
    expect(screen.getByLabelText('Sort, Priority · By project')).toBeOnTheScreen();
  });

  it('filters Show and Show completed from the filter sheet, with saved filters on top', async () => {
    mockSaved.place = [
      { id: 'f1', name: 'Created', scope: 'my_tasks', query: { creatorIds: ['me'] } },
      { id: 'f2', name: 'By project', scope: 'my_tasks', query: { groupBy: 'project' } },
    ];
    mockSaved.all = mockSaved.place;
    setup([makeTask({ id: 'b', title: 'Water plants' })]);
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByTestId(searchFilterBarTestIDs('my-tasks').filter));
    // Completion (KD-10.7): "All" is the former Show completed switch, "Not done" turns it off.
    expect(screen.getByTestId(TestIds.myTasksList.completedOff)).toBeChecked();
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.completedToggle));
    expect(useMyTasksOptions.getState().showCompleted).toBe(true);
    expect(screen.getByTestId(TestIds.myTasksList.completedToggle)).toBeChecked();
    const filterButton = () => screen.getByTestId(searchFilterBarTestIDs('my-tasks').filter);
    expect(filterButton()).toHaveProp('accessibilityLabel', 'Filter, 1 on');
    await fireEvent.press(screen.getByLabelText('Saved filter, Created'));
    expect(useMyTasksOptions.getState()).toMatchObject({ show: 'created', showCompleted: false });
    expect(filterButton()).toHaveProp('accessibilityLabel', 'Filter, saved filter Created on');
    // Tapping the selected one clears it (F-5e).
    await fireEvent.press(screen.getByLabelText('Saved filter, Created'));
    expect(useMyTasksOptions.getState().show).toBe('mine');
    await fireEvent.press(screen.getByLabelText('Move Created down'));
    expect(mockMove).toHaveBeenCalledWith(mockSaved.place, { id: 'f1' }, 'down');
  });

  it('collapses Overdue and No due date, remembered per person (F-4a)', async () => {
    setup([
      makeTask({ id: 'late', title: 'Pay rent', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) }),
      makeTask({ id: 'b', title: 'Water plants' }),
    ]);
    await render(<MyTasksScreen />);
    const overdue = screen.getByTestId(TestIds.myTasksList.section('overdue'));
    expect(overdue).toBeExpanded();
    await fireEvent.press(overdue);
    expect(screen.queryByText('Pay rent')).toBeNull();
    expect(screen.getByText('Overdue · 1')).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.myTasksList.section('overdue'))).toBeCollapsed();
    expect(useMyTasksOptions.getState().collapsed).toEqual({ me: ['overdue'] });
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.section('no-date')));
    expect(screen.queryByText('Water plants')).toBeNull();
    // Not the empty state: the sections are still there.
    expect(screen.queryByText('All done')).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.section('overdue')));
    expect(screen.getByText('Pay rent')).toBeOnTheScreen();
  });

  it('opens collapsed sections with matches while searching, then closes them again', async () => {
    useMyTasksOptions.setState({ collapsed: { me: ['overdue', 'no-date'] } });
    setup([
      makeTask({ id: 'late', title: 'Pay rent', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) }),
      makeTask({ id: 'b', title: 'Water plants' }),
    ]);
    await render(<MyTasksScreen />);
    expect(screen.queryByText('Pay rent')).toBeNull();
    const input = screen.getByTestId(searchFilterBarTestIDs('my-tasks').input);
    await fireEvent.changeText(input, 'rent');
    expect(screen.getByText('Pay rent')).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.myTasksList.section('overdue'))).toBeExpanded();
    // No match in No due date: that section is not shown at all.
    expect(screen.queryByTestId(TestIds.myTasksList.section('no-date'))).toBeNull();
    expect(useMyTasksOptions.getState().collapsed).toEqual({ me: ['overdue', 'no-date'] });
    await fireEvent.changeText(input, '');
    expect(screen.queryByText('Pay rent')).toBeNull();
    expect(screen.queryByText('Water plants')).toBeNull();
    expect(screen.getByTestId(TestIds.myTasksList.section('overdue'))).toBeCollapsed();
  });

  describe('Project and People (KD-90)', () => {
    const work = makeProject({ id: 'work', name: 'Work', key: 'WORK' });
    const F = TestIds.filters;
    const button = () => screen.getByTestId(searchFilterBarTestIDs('my-tasks').filter);
    beforeEach(() => {
      m.useMyTasks.mockReturnValue({
        data: [
          makeTask({ id: 'h', title: 'Paint wall', assigneeIds: ['me'], creatorId: 'me' }),
          makeTask({
            id: 'w1',
            projectId: 'work',
            title: 'Send report',
            assigneeIds: ['me', 'amit'],
            creatorId: 'me',
          }),
          makeTask({
            id: 'w2',
            projectId: 'work',
            title: 'Book room',
            assigneeIds: ['me'],
            creatorId: 'ravi',
          }),
        ],
        loading: false,
        error: null,
      });
      m.useAllProjects.mockReturnValue({ data: [project, work], loading: false, error: null });
    });

    it('filters by project, then by person too; Reset clears both', async () => {
      await render(<MyTasksScreen />);
      await fireEvent.press(button());
      await fireEvent.press(screen.getByTestId(F.projects.row));
      await fireEvent.press(screen.getByTestId(F.projects.option('work')));
      expect(screen.queryByText('Paint wall')).toBeNull();
      expect(screen.getByText('Show 2 tasks')).toBeOnTheScreen();
      expect(button()).toHaveProp('accessibilityLabel', 'Filter, 1 on');
      await fireEvent.press(screen.getByTestId(F.people.row));
      // The creator counts, although the task is not assigned to them.
      await fireEvent.press(screen.getByTestId(F.people.option('ravi')));
      expect(screen.getByText('Book room')).toBeOnTheScreen();
      expect(screen.queryByText('Send report')).toBeNull();
      expect(screen.getByText('Show 1 task')).toBeOnTheScreen();
      expect(button()).toHaveProp('accessibilityLabel', 'Filter, 2 on');
      await fireEvent.press(screen.getByTestId(F.people.option('amit')));
      expect(screen.getByText('Show 2 tasks')).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId(F.reset));
      expect(screen.getByText('Show 3 tasks')).toBeOnTheScreen();
      expect(button()).toHaveProp('accessibilityLabel', 'Filter');
    });

    it('applies a saved filter with projects and people', async () => {
      mockSaved.place = [
        {
          id: 'f1',
          name: 'Amit at work',
          scope: 'my_tasks',
          query: { projectIds: ['work'], assigneeIds: ['amit'] },
        },
      ];
      await render(<MyTasksScreen />);
      await fireEvent.press(button());
      await fireEvent.press(screen.getByLabelText('Saved filter, Amit at work'));
      expect(screen.getByText('Send report')).toBeOnTheScreen();
      expect(screen.queryByText('Book room')).toBeNull();
      expect(button()).toHaveProp('accessibilityLabel', 'Filter, saved filter Amit at work on');
    });

    it('keeps the picks of each signed-in person apart', async () => {
      useMyTasksOptions.getState().set('other', { projectIds: ['work'] });
      await render(<MyTasksScreen />);
      expect(screen.getByText('Paint wall')).toBeOnTheScreen();
      expect(button()).toHaveProp('accessibilityLabel', 'Filter');
    });

    it('says the filter hides everything when the picked project is gone, and clears it', async () => {
      useMyTasksOptions.getState().set('me', { projectIds: ['gone'], sort: 'priority' });
      await render(<MyTasksScreen />);
      expect(screen.getByTestId(TestIds.myTasksList.noneFiltered)).toBeOnTheScreen();
      expect(screen.queryByText('All done')).toBeNull();
      await fireEvent.press(screen.getByTestId(TestIds.myTasksList.clearFilters));
      expect(screen.getByText('Paint wall')).toBeOnTheScreen();
      expect(useMyTasksOptions.getState().sort).toBe('priority');
    });

    it('drops a ticked task that the filter no longer shows', async () => {
      useMyTasksOptions.getState().set('me', { personIds: ['amit', 'ravi'] });
      const view = await render(<MyTasksScreen />);
      await fireEvent(screen.getByTestId(TestIds.myTasksList.row('w1')), 'longPress');
      await fireEvent.press(screen.getByTestId(TestIds.myTasksList.row('w2')));
      expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('2 selected');
      expect(screen.getByTestId(TestIds.bulk.filtered)).toBeOnTheScreen();
      const tasks = m
        .useMyTasks()
        .data.map((t) => (t.id === 'w1' ? { ...t, assigneeIds: ['me'] } : t));
      m.useMyTasks.mockReturnValue({ data: tasks, loading: false, error: null });
      await view.rerender(<MyTasksScreen />);
      expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('1 selected');
    });
  });
});

describe('Board (KD-68)', () => {
  const T = TestIds.myTasksList;
  const personal = makeProject({ id: 'personal_me', name: 'Personal', key: 'ME', personal: true });
  const work = makeProject({ id: 'work', name: 'Work', key: 'WORK', ownerId: 'amit' });
  const show = (tasks: ReturnType<typeof makeTask>[], projects = [work, project, personal]) => {
    m.useMyTasks.mockReturnValue({ data: tasks, loading: false, error: null });
    m.useAllProjects.mockReturnValue({ data: projects, loading: false, error: null });
  };
  const tasks = [
    makeTask({ id: 'w1', projectId: 'work', title: 'Send report', columnId: 'doing' }),
    makeTask({ id: 'w2', projectId: 'work', title: 'Book room' }),
    makeTask({ id: 'h1', title: 'Paint wall' }),
    makeTask({ id: 'p1', projectId: 'personal_me', title: 'Renew passport', assigneeIds: [] }),
  ];
  const onBoard = () => useMyTasksOptions.setState({ views: { me: 'board' } });
  const ids = (pattern: RegExp) => testIdsInOrder(screen.toJSON()).filter((id) => pattern.test(id));

  it('is chosen in the View menu, which lists only what is ready, and is remembered per person', async () => {
    show(tasks);
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(T.list)).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('More'));
    expect(ids(/^(project|views)\.(view|table|calendar|swimlanes)/)).toEqual([
      TestIds.project.viewBoard,
      TestIds.project.viewList,
      TestIds.views.table,
      TestIds.views.calendar,
    ]);
    await fireEvent.press(screen.getByTestId(TestIds.project.viewBoard));
    expect(screen.getByTestId(T.board)).toBeOnTheScreen();
    expect(screen.queryByTestId(T.list)).toBeNull();
    expect(useMyTasksOptions.getState().views).toEqual({ me: 'board' });
    // Reset and saved filters leave the view alone.
    await act(async () => useMyTasksOptions.getState().reset('me'));
    expect(screen.getByTestId(T.board)).toBeOnTheScreen();
    await act(async () => useAuthStore.setState({ pid: 'other' }));
    expect(screen.queryByTestId(T.board)).toBeNull();
  });

  it('opens as List when a newer version stored a view this one lacks', async () => {
    show(tasks);
    useMyTasksOptions.setState({ views: { me: 'timeline' } });
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(T.list)).toBeOnTheScreen();
  });

  it('has a column per project, Personal first, with the Status on the cards', async () => {
    show(tasks);
    onBoard();
    await render(<MyTasksScreen />);
    expect(ids(/^my-tasks\.strip-/)).toEqual(
      ['personal_me', 'home', 'work'].map((id) => T.stripItem(id)),
    );
    expect(screen.getByTestId(T.stripItem('work'))).toHaveProp(
      'accessibilityLabel',
      'Work, 2 tasks',
    );
    expect(ids(/^my-tasks\.column-/)[0]).toBe(T.column('personal_me'));
    expect(
      within(screen.getByTestId(T.card('h1'))).getByText('To do', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(/^Paint wall\. HOME-12\. To do\. .*Home setup$/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.card('h1')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/project/[projectId]/task/[taskId]',
      params: { projectId: 'home', taskId: 'h1' },
    });
  });

  it('adds a task in the project of the column', async () => {
    show(tasks);
    onBoard();
    await render(<MyTasksScreen />);
    await fireEvent.press(screen.getByLabelText('Add task to Home setup'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/project/new-task',
      params: { projectId: 'home' },
    });
  });

  it('has no "Add task" for a Viewer, nor where I only have single tasks', async () => {
    show([tasks[2]!], [project]);
    m.useProjectRole.mockReturnValue(roleOf('viewer'));
    onBoard();
    const view = await render(<MyTasksScreen />);
    expect(screen.queryByTestId(T.addTask('home'))).toBeNull();
    expect(screen.queryByLabelText('Shared tasks')).toBeNull();
    m.useProjectRole.mockReturnValue(roleOf('member'));
    show([tasks[2]!], []);
    m.useProjectCards.mockReturnValue({ data: [project as never], loading: false, error: null });
    await view.rerender(<MyTasksScreen />);
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
    expect(screen.queryByTestId(T.addTask('home'))).toBeNull();
    expect(screen.getByLabelText('Shared tasks')).toBeOnTheScreen();
  });

  it('selects by holding, and "Select all" takes one column', async () => {
    show(tasks);
    onBoard();
    await render(<MyTasksScreen />);
    await fireEvent(screen.getByTestId(T.card('p1')), 'longPress');
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('1 selected');
    expect(screen.getByTestId(T.card('p1'))).toBeChecked();
    expect(screen.getByTestId(T.moreButton)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(T.card('p1')));
    await fireEvent.press(screen.getByTestId(TestIds.bulk.selectAllIn('home')));
    expect(screen.getByTestId(T.card('h1'))).toBeChecked();
    expect(screen.getByTestId(T.card('p1'))).not.toBeChecked();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('offers no "Group by" and does not count it on the Sort button', async () => {
    show(tasks);
    onBoard();
    useMyTasksOptions.setState({ group: 'project' });
    await render(<MyTasksScreen />);
    expect(screen.getByLabelText('Sort')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(searchFilterBarTestIDs('my-tasks').sort));
    expect(screen.getByTestId(T.sortBy('due'))).toBeOnTheScreen();
    expect(screen.queryByTestId(T.groupBy('due'))).toBeNull();
  });

  it('searches; says when nothing is left; shows completed tasks only with "All"', async () => {
    show([tasks[2]!, makeTask({ id: 'd', title: 'Old one', statusCategory: 'done' })]);
    onBoard();
    await render(<MyTasksScreen />);
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
    await act(async () => useMyTasksOptions.getState().set('me', { showCompleted: true }));
    expect(screen.getByText('Home setup · 2')).toBeOnTheScreen();
    const input = screen.getByTestId(searchFilterBarTestIDs('my-tasks').input);
    await fireEvent.changeText(input, 'old');
    expect(screen.getByText('Home setup · 1')).toBeOnTheScreen();
    await fireEvent.changeText(input, 'nothing like this');
    expect(screen.queryByTestId(T.board)).toBeNull();
    expect(screen.getByTestId(T.noMatch)).toBeOnTheScreen();
  });

  it('waits for the names of the projects', async () => {
    m.useMyTasks.mockReturnValue({ data: tasks, loading: false, error: null });
    m.useAllProjects.mockReturnValue({ data: [], loading: true, error: null });
    onBoard();
    const view = await render(<MyTasksScreen />);
    expect(screen.getByTestId(T.skeleton)).toBeOnTheScreen();
    m.useAllProjects.mockReturnValue({ data: [project], loading: false, error: null });
    await view.rerender(<MyTasksScreen />);
    expect(screen.getAllByText('Unknown project · 1')).not.toHaveLength(0);
  });

  it('follows the scrolling and keeps the project in view when columns come and go', async () => {
    show(tasks);
    onBoard();
    const view = await render(<MyTasksScreen />);
    const selected = () =>
      ['personal_me', 'home', 'work'].filter(
        (id) => screen.queryByTestId(T.stripItem(id))?.props.accessibilityState?.selected,
      );
    expect(selected()).toEqual(['personal_me']);
    const { width } = Dimensions.get('window');
    const columns = screen.getByTestId(T.boardColumns);
    await fireEvent.scroll(columns, { nativeEvent: { contentOffset: { x: width - 40, y: 0 } } });
    expect(selected()).toEqual(['home']);
    // The only task in Personal is done.
    show(tasks.slice(0, 3));
    await view.rerender(<MyTasksScreen />);
    expect(selected()).toEqual(['home']);
    await fireEvent.press(screen.getByTestId(T.stripItem('work')));
    expect(selected()).toEqual(['work']);
  });

  it('draws only the columns and cards near the screen (50 projects, 500 tasks)', async () => {
    const projects = Array.from({ length: 50 }, (_, i) =>
      makeProject({ id: `p${i}`, name: `Project ${String(i).padStart(2, '0')}` }),
    );
    show(
      projects.flatMap((p) =>
        Array.from({ length: 10 }, (_, i) => makeTask({ id: `${p.id}-${i}`, projectId: p.id })),
      ),
      projects,
    );
    onBoard();
    await render(<MyTasksScreen />);
    expect(ids(/^my-tasks\.strip-/)).toHaveLength(50);
    expect(ids(/^my-tasks\.column-/).length).toBeLessThanOrEqual(4);
    expect(ids(/^my-tasks\.card-/).length).toBeLessThanOrEqual(32);
    // A role is asked for only where a column is drawn.
    const asked = new Set(m.useProjectRole.mock.calls.map(([p]) => p?.id));
    expect(asked.size).toBeLessThanOrEqual(4);
  });
});

describe('Table (KD-68)', () => {
  const T = TestIds.table;
  const personal = makeProject({ id: 'personal_me', name: 'Personal', key: 'ME', personal: true });
  const work = makeProject({
    id: 'work',
    name: 'Work',
    key: 'WORK',
    ownerId: 'amit',
    columns: [
      { id: 'todo', name: 'Open', category: 'open', order: 'a0' },
      { id: 'quote', name: 'Waiting for quote', category: 'in_progress', order: 'a1' },
      { id: 'done', name: 'Paid', category: 'done', order: 'a2' },
    ],
    tags: { t1: { name: 'Client', color: 'blue' } },
  } as Parameters<typeof makeProject>[0]);
  const show = (tasks: ReturnType<typeof makeTask>[], projects = [work, project, personal]) => {
    m.useMyTasks.mockReturnValue({ data: tasks, loading: false, error: null });
    m.useAllProjects.mockReturnValue({ data: projects, loading: false, error: null });
  };
  const tasks = [
    makeTask({ id: 'w1', projectId: 'work', title: 'Send report', columnId: 'quote' }),
    makeTask({ id: 'h1', title: 'Paint wall', dueAt: ts(new Date(2030, 0, 2).getTime()) }),
    makeTask({ id: 'p1', projectId: 'personal_me', title: 'Renew passport', assigneeIds: [] }),
  ];
  const hidden = { includeHiddenElements: true };
  const cell = (id: string, column: string) => screen.getByTestId(T.cell(id, column), hidden);
  const rows = () =>
    testIdsInOrder(screen.toJSON())
      .filter((id) => id.startsWith('table.row-'))
      .map((id) => id.slice('table.row-'.length));
  const onTable = (prefs = {}) =>
    useMyTasksOptions.setState({ views: { me: 'table' }, tables: { me: prefs } });

  it('has a Project column, and each row the Statuses and tags of its own project', async () => {
    show(tasks.map((t) => ({ ...t, tagIds: ['t1'] })));
    onTable({ columns: ['project', 'status', 'tags'] });
    await render(<MyTasksScreen />);
    expect(screen.getByTestId(TestIds.myTasksList.table)).toBeOnTheScreen();
    expect(cell('w1', 'project')).toHaveTextContent(/Work$/);
    expect(cell('w1', 'status')).toHaveTextContent('Waiting for quote');
    expect(cell('w1', 'tags')).toHaveTextContent('Client');
    expect(cell('h1', 'tags')).toHaveTextContent('Errands');
    expect(
      screen.getByLabelText('Paint wall. Project Home setup. Status To do. Tags Errands.'),
    ).toBeOnTheScreen();
    await fireEvent.press(cell('w1', 'status'));
    for (const name of ['Open', 'Paid']) expect(screen.getByText(name)).toBeOnTheScreen();
    expect(screen.queryByText('Doing')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('sorts by a header; the Sort sheet shows the same, saved filters and Reset leave it', async () => {
    show(tasks);
    onTable();
    await render(<MyTasksScreen />);
    // The due date to begin with; no date goes last.
    expect(rows()[0]).toBe('h1');
    expect(screen.getByLabelText('Sort')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Sort by Project.'));
    expect(rows()).toEqual(['h1', 'p1', 'w1']);
    await fireEvent.press(screen.getByLabelText('Sort by Project. Sorted ascending.'));
    expect(rows()).toEqual(['w1', 'p1', 'h1']);
    await fireEvent.press(screen.getByTestId(searchFilterBarTestIDs('my-tasks').sort));
    expect(screen.getByTestId(TestIds.filters.sort('project'))).toBeChecked();
    expect(screen.getByTestId(TestIds.filters.directionTo('desc'))).toBeChecked();
    expect(screen.queryByTestId(TestIds.myTasksList.groupBy('due'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.filters.sort('title')));
    expect(rows()).toEqual(['w1', 'p1', 'h1']);
    const stored = { sort: 'title', direction: 'desc' };
    expect(useMyTasksOptions.getState().tables.me?.sort).toEqual(stored);
    // The List keeps its own.
    expect(useMyTasksOptions.getState().sort).toBe('due');
    await act(async () => useMyTasksOptions.getState().reset('me'));
    expect(useMyTasksOptions.getState().tables.me?.sort).toEqual(stored);
  });

  it('opens the task from a cell I may not edit', async () => {
    // Created by me in a project where I am a Viewer now, assigned to someone else.
    show([
      makeTask({ id: 'v', projectId: 'work', assigneeIds: ['amit'], priority: 'high' }),
      makeTask({ id: 'mine', projectId: 'work', creatorId: 'me' }),
    ]);
    useMyTasksOptions.setState({ show: 'created' });
    m.useProjectRole.mockReturnValue(roleOf('viewer'));
    onTable();
    const view = await render(<MyTasksScreen />);
    await fireEvent.press(cell('v', 'priority'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][0].params).toEqual({ projectId: 'work', taskId: 'v' });
    expect(screen.getByTestId(T.circle('v'))).toBeDisabled();
    expect(screen.queryByText('Urgent')).toBeNull();
    // Assigned to me: also a Viewer changes it.
    await fireEvent.press(cell('mine', 'priority'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Urgent')).toBeOnTheScreen();
    await view.unmount();
    m.useProjectRole.mockReturnValue(roleOf('member'));
    await render(<MyTasksScreen />);
    await fireEvent.press(cell('v', 'priority'));
    expect(screen.getByText('Urgent')).toBeOnTheScreen();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('opens the task from its Project cell: a task is not moved here', async () => {
    show(tasks);
    onTable();
    await render(<MyTasksScreen />);
    await fireEvent.press(cell('h1', 'project'));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('selects by holding; then a tap anywhere on a row ticks it', async () => {
    show(tasks);
    onTable();
    await render(<MyTasksScreen />);
    await fireEvent(cell('w1', 'status'), 'longPress');
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('1 selected');
    await fireEvent.press(cell('p1', 'priority'));
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('2 selected');
    expect(screen.queryByText('Urgent')).toBeNull();
    await fireEvent.press(cell('w1', 'due'));
    expect(screen.getByTestId(TestIds.bulk.count)).toHaveTextContent('1 selected');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows the tasks of the List: no subtask under its parent (KD-99), completed with "All"', async () => {
    show([
      ...tasks,
      makeTask({ id: 'sub', title: 'Buy paint', parentId: 'h1', ancestorIds: ['h1'] }),
      makeTask({ id: 'old', title: 'Old one', statusCategory: 'done', columnId: 'done' }),
    ]);
    onTable();
    await render(<MyTasksScreen />);
    expect(rows().sort()).toEqual(['h1', 'p1', 'w1']);
    expect(screen.getByTestId(T.count)).toHaveTextContent('3 tasks');
    await act(async () => useMyTasksOptions.getState().set('me', { showCompleted: true }));
    expect(rows()).toContain('old');
    const input = screen.getByTestId(searchFilterBarTestIDs('my-tasks').input);
    await fireEvent.changeText(input, 'buy paint');
    expect(rows()).toEqual(['sub']);
    await fireEvent.changeText(input, 'nothing like this');
    expect(screen.getByTestId(TestIds.myTasksList.noMatch)).toBeOnTheScreen();
    expect(screen.queryByTestId(T.view)).toBeNull();
  });

  it('draws only the rows near the screen (500 tasks)', async () => {
    const projects = Array.from({ length: 50 }, (_, i) =>
      makeProject({ id: `p${i}`, name: `Project ${i}`, ownerId: 'amit' }),
    );
    show(
      Array.from({ length: 500 }, (_, i) =>
        makeTask({ id: `n${i}`, projectId: `p${i % 50}`, dueAt: ts(1e12 + i * 1000) }),
      ),
      projects,
    );
    onTable();
    await render(<MyTasksScreen />);
    expect(rows().length).toBeLessThanOrEqual(40);
    const scroll = screen.getByTestId(T.scroll);
    const height = 600;
    await fireEvent(scroll, 'layout', { nativeEvent: { layout: { height, width: 400 } } });
    // Font scale 2 in tests: rows of 73.
    await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 250 * 73 } } });
    expect(rows()).toContain('n250');
    expect(rows()).toContain('n258');
    expect(rows()).not.toContain('n0');
    expect(rows().length).toBeLessThanOrEqual(40);
    expect(screen.getByTestId(T.count)).toHaveTextContent('500 tasks');
    // Every task is assigned to me: no role was asked for.
    expect(m.useProjectRole.mock.calls.every(([p]) => !p)).toBe(true);
  });

  it('asks for my role only in projects with a row on screen that needs it', async () => {
    const projects = Array.from({ length: 200 }, (_, i) =>
      makeProject({ id: `p${i}`, name: `Project ${i}`, ownerId: 'amit' }),
    );
    show(
      projects.map((p, i) => makeTask({ id: `n${i}`, projectId: p.id, assigneeIds: ['amit'] })),
      projects,
    );
    useMyTasksOptions.setState({ show: 'created' });
    onTable();
    await render(<MyTasksScreen />);
    const asked = new Set(m.useProjectRole.mock.calls.flatMap(([p]) => (p ? [p.id] : [])));
    expect(asked.size).toBeGreaterThan(0);
    expect(asked.size).toBeLessThanOrEqual(rows().length);
    expect(rows().length).toBeLessThan(50);
  });
});
