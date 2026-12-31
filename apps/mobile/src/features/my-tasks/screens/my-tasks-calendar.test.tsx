/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { searchFilterBarTestIDs } from '@/components/search-filter-bar';
import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { localDayKey, localNoonOfDay } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { weekOf } from '@/features/board/domain/calendar';
import type { RecordedGesture } from '@/features/tasks/__fixtures__/stubs';
import { makeProject, makeTask as makeAnyTask, ts } from '@/features/tasks/__fixtures__/tasks';
import { setDate } from '@/features/tasks/data/task-actions';
import { useAuthStore } from '@/stores/auth';

import { MyTasksScreen } from './my-tasks-screen';
import { DEFAULT_OPTIONS } from '../domain/sections';
import { useMyTasksOptions } from '../stores/my-tasks-options';

/** KD-68 slice 3: My Tasks as a Calendar. */

const mockPush = jest.fn();
const mockFab = jest.fn();
const mockPresent = jest.fn();
const mockDueSheet: { apply?: (kind: 'due', ms: number | null, hasTime: boolean) => void } = {};

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(),
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));
jest.mock('expo-localization', () => ({
  ...jest.requireActual('expo-localization'),
  getCalendars: () => [{ firstWeekday: 2 }],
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
jest.mock('@/features/tasks/components/new-task-fab', () => ({
  NewTaskFab: (props: object) => {
    mockFab(props);
    return null;
  },
}));
jest.mock('@/features/tasks/components/date-sheet', () => ({
  DateSheet: ({ ref, onApply }: { ref: object; onApply: () => void }) => {
    require('react').useImperativeHandle(ref, () => ({ present: mockPresent }));
    mockDueSheet.apply = onApply;
    return null;
  },
}));
jest.mock('@/features/tasks/data/task-actions', () => ({ setDate: jest.fn() }));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: () => null,
  ActionSheet: require('@/features/tasks/__fixtures__/stubs').ActionSheetStub,
}));
jest.mock('@/features/members/components/people-picker', () => ({ PeoplePicker: () => null }));
jest.mock('@/features/members/data/invites', () => ({}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    get: (id: string) => ({ personId: id, name: id, avatarUrl: null, dormant: false }),
    nameOf: (id: string) => id,
  }),
}));
jest.mock('@/features/bulk', () => ({
  ...jest.requireActual('@/features/bulk/rows'),
  SelectionContext: jest.requireActual('@/features/bulk/selection').SelectionContext,
  BulkBar: () => null,
  SelectButton: () => {
    const { Text } = require('react-native');
    return <Text>Select tasks</Text>;
  },
}));
jest.mock('@/data/members', () => ({ useMyRoles: jest.fn(() => new Map()) }));
jest.mock('@/data/saved-filters', () => ({
  useSavedFilters: () => ({ all: [], place: [], loading: false }),
  moveSavedFilterDoc: jest.fn(),
}));
jest.mock('@/data', () => ({
  useMyTasks: jest.fn(),
  useTasksWaitingForMe: jest.fn(() => ({ data: [], loading: false, error: null })),
  useAllProjects: jest.fn(),
  useProjectCards: jest.fn(),
  useProjectRole: jest.fn(),
  useWriteErrors: (pick: (s: object) => unknown) => pick({ errors: [] }),
  projectCardAsProject: jest.fn((card) => card),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
}));

const m = data as jest.Mocked<typeof data>;
const { useMyRoles } = jest.requireMock('@/data/members') as { useMyRoles: jest.Mock };
const T = TestIds.calendar;
const bar = searchFilterBarTestIDs('my-tasks');

const today = localDayKey(Date.now());
const noon = (key: string) => localNoonOfDay(key) as number;
/** Large text in tests: the month is one week, Monday first. */
const week = weekOf(today, 1).map((d) => d.key);
const otherDay = week.find((k) => k !== today) as string;

const makeTask = (patch: Partial<TaskDoc> = {}) =>
  makeAnyTask({ assigneeIds: ['me'], dueAt: ts(noon(today)), ...patch } as Partial<TaskDoc>);
const home = makeProject();
const work = makeProject({ id: 'work', name: 'Work', key: 'WORK', ownerId: 'amit' });
const personal = makeProject({ id: 'personal_me', name: 'Personal', key: 'ME', personal: true });

const roleOf = (role: 'member' | 'viewer') =>
  ({ role, permissions: { editTasks: role !== 'viewer' }, loading: false }) as ReturnType<
    typeof data.useProjectRole
  >;
const show = (tasks: TaskDoc[], projects = [work, home, personal]) => {
  m.useMyTasks.mockReturnValue({ data: tasks, loading: false, error: null });
  m.useAllProjects.mockReturnValue({ data: projects, loading: false, error: null });
};

/** The gestures of the row of a task. */
function gestures(testID: string): Record<string, RecordedGesture> {
  const all = screen
    .getAllByTestId('gestures')
    .filter((n) => n.children.some((c) => typeof c !== 'string' && c.props.testID === testID))
    .flatMap((n) => n.props.gestures as RecordedGesture[]);
  return Object.fromEntries(all.map((g) => [g.kind, g]));
}
/** Lifts a row and drops it on a day; the month fills the window of 700 by 100. */
async function drag(testID: string, day: string) {
  const e = {
    absoluteX: week.indexOf(day) * 100 + 50,
    absoluteY: 50,
    translationX: 80,
    translationY: -200,
  };
  await act(async () => gestures(testID).pan?.onStart?.(e));
  await act(async () => gestures(testID).pan?.onEnd?.(e, true));
}
const hold = (testID: string) =>
  act(async () => {
    const { pan, hold: press } = gestures(testID);
    if (pan?.enabled) pan.onEnd?.({ translationX: 0, translationY: 0 }, true);
    else press?.onStart?.({});
  });
const rows = () =>
  screen.queryAllByTestId(/^calendar\.(no-date-)?row-/).map((n) => n.props.testID as string);
const lastFab = () => mockFab.mock.lastCall?.[0].context;

const native = (
  jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods') as {
    default: { measureInWindow: jest.Mock };
  }
).default;

beforeEach(() => {
  jest.clearAllMocks();
  native.measureInWindow.mockImplementation((done: (...box: number[]) => void) =>
    done(0, 0, 700, 100),
  );
  useAuthStore.setState({ pid: 'me' });
  useMyTasksOptions.setState({
    ...DEFAULT_OPTIONS,
    collapsed: {},
    picks: {},
    views: { me: 'calendar' },
    tables: {},
  });
  m.useProjectCards.mockReturnValue({ data: [], loading: false, error: null });
  m.useProjectRole.mockReturnValue(roleOf('member'));
  useMyRoles.mockReturnValue(new Map());
});

it('opens on today, with the project on each row; a tap opens the task', async () => {
  show([
    makeTask({ id: 'w1', projectId: 'work', title: 'Send report' }),
    makeTask({ id: 'h1', title: 'Paint wall' }),
    makeTask({ id: 'x1', projectId: 'gone', title: 'Lost' }),
    makeTask({ id: 'p1', projectId: 'personal_me', title: 'Someday', dueAt: null }),
  ]);
  await render(<MyTasksScreen />);
  expect(screen.getByTestId(TestIds.myTasksList.calendar)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Send report\. WORK-12\. .*\. Work$/)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Paint wall\. .*\. Home setup$/)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Lost\. .*\. Unknown project$/)).toBeOnTheScreen();
  expect(screen.getByText('Work', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText('No due date · 1')).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId(T.noDate));
  expect(rows()).toContain(T.noDateRow('p1'));
  await act(async () => gestures(T.row('w1')).tap?.onEnd?.({}, true));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/project/[projectId]/task/[taskId]',
    params: { projectId: 'work', taskId: 'w1' },
  });
});

it('has no sort and no selecting, as in a project', async () => {
  show([makeTask()]);
  await render(<MyTasksScreen />);
  expect(screen.getByTestId(bar.filter)).toBeOnTheScreen();
  expect(screen.queryByTestId(bar.sort)).toBeNull();
  expect(screen.queryByText('Select tasks')).toBeNull();
  await hold(T.row('t1'));
  expect(screen.getByTestId(TestIds.taskMenu.open)).toBeOnTheScreen();
  expect(screen.queryByTestId(TestIds.taskMenu.select)).toBeNull();
  await act(async () => useMyTasksOptions.getState().setView('me', 'list'));
  expect(screen.getByTestId(bar.sort)).toBeOnTheScreen();
  expect(screen.getByText('Select tasks')).toBeOnTheScreen();
});

it('dragging a row to a day changes the due date and keeps the time', async () => {
  const at = new Date(noon(today)).setHours(9, 30);
  show([
    makeTask({ id: 'day', projectId: 'work' }),
    makeTask({ id: 'timed', dueAt: ts(at) as never, dueHasTime: true }),
  ]);
  await render(<MyTasksScreen />);
  await drag(T.row('day'), otherDay);
  expect(setDate).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'day' }),
    'due',
    noon(otherDay),
    false,
    noon(today),
  );
  await drag(T.row('timed'), otherDay);
  expect(setDate).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'timed' }),
    'due',
    new Date(noon(otherDay)).setHours(9, 30),
    true,
    at,
  );
});

it('drops on the day where it is after the month unfolded', async () => {
  show([makeTask({ id: 'day', projectId: 'work' })]);
  await render(<MyTasksScreen />);
  const at = { absoluteX: week.indexOf(otherDay) * 100 + 50, absoluteY: 350, translationY: -90 };
  const pan = () => gestures(T.row('day')).pan;
  await act(async () => pan()?.onStart?.({ ...at, translationX: 0 }));
  // Lifting made the month taller: the point is now on it.
  native.measureInWindow.mockImplementation((done: (...box: number[]) => void) =>
    done(0, 0, 700, 400),
  );
  await fireEvent(screen.getByTestId(T.day(otherDay)), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 700, height: 400 } },
  });
  await act(async () => pan()?.onEnd?.({ ...at, translationX: 80 }, true));
  expect(setDate).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'day' }),
    'due',
    noon(otherDay),
    false,
    noon(today),
  );
});

it('moves the Linked task and the task of the project that was lifted, not one with the same id', async () => {
  show([
    makeTask({ id: 'same', projectId: 'work' }),
    makeTask({ id: 'same', projectId: 'home' }),
    makeTask({ id: 'linked', projectId: 'personal_me', kind: 'mirror' } as Partial<TaskDoc>),
  ]);
  await render(<MyTasksScreen />);
  const pans = screen
    .getAllByTestId('gestures')
    .filter((n) =>
      n.children.some((c) => typeof c !== 'string' && c.props.testID === T.row('same')),
    )
    .map((n) => (n.props.gestures as RecordedGesture[])[0] as RecordedGesture);
  expect(pans).toHaveLength(2);
  const e = {
    absoluteX: week.indexOf(otherDay) * 100 + 50,
    absoluteY: 50,
    translationX: 90,
    translationY: 0,
  };
  for (const pan of pans) {
    await act(async () => pan.onStart?.(e));
    await act(async () => pan.onEnd?.(e, true));
  }
  const moved = jest.mocked(setDate).mock.calls.map(([t]) => t.projectId);
  expect(moved.sort()).toEqual(['home', 'work']);
  // A Linked task follows its original.
  expect(gestures(T.row('linked')).pan?.enabled).toBe(false);
});

it('lifts only a row I may change, and asks for my role only where that decides', async () => {
  useMyTasksOptions.setState({ show: 'created' });
  m.useProjectRole.mockImplementation((p) => roleOf(p?.id === 'viewed' ? 'viewer' : 'member'));
  const viewed = makeProject({ id: 'viewed', name: 'Viewed', ownerId: 'amit' });
  const others = { assigneeIds: ['amit'] };
  show(
    [
      makeTask({ id: 'mine', projectId: 'viewed' }),
      makeTask({ id: 'theirs', projectId: 'viewed', ...others }),
      makeTask({ id: 'member', projectId: 'work', ...others }),
      makeTask({ id: 'owner', projectId: 'home', ...others }),
      makeTask({ id: 'later', projectId: 'far', ...others, dueAt: ts(noon(otherDay)) as never }),
    ],
    [viewed, work, home, makeProject({ id: 'far', name: 'Far', ownerId: 'amit' })],
  );
  await render(<MyTasksScreen />);
  const lifts = Object.fromEntries(
    ['mine', 'theirs', 'member', 'owner'].map((id) => [id, gestures(T.row(id)).pan?.enabled]),
  );
  expect(lifts).toEqual({ mine: true, theirs: false, member: true, owner: true });
  const asked = new Set(m.useProjectRole.mock.calls.flatMap(([p]) => (p ? [p.id] : [])));
  expect([...asked].sort()).toEqual(['viewed', 'work']);
  // The menu of a task I may not change has no "Change due date".
  useMyRoles.mockReturnValue(new Map([['viewed', 'viewer']]));
  await hold(T.row('theirs'));
  expect(useMyRoles.mock.lastCall?.[0].map((p: { id: string }) => p.id)).toEqual(['viewed']);
  expect(screen.getByTestId(TestIds.taskMenu.open)).toBeOnTheScreen();
  expect(screen.queryByTestId(T.changeDue)).toBeNull();
});

it('changes the date without dragging: "Change due date" in the menu of the row', async () => {
  // It repeated: its next one is there.
  const recurrence = { freq: 'weekly', seriesId: 'r', nextTaskId: 'r_r1' } as never;
  show([makeTask({ id: 'r', projectId: 'work', recurrence })]);
  useMyRoles.mockReturnValue(new Map([['work', 'viewer']]));
  await render(<MyTasksScreen />);
  const row = screen.getByTestId(T.row('r'));
  expect(row.props.accessibilityActions).toContainEqual({ name: 'due', label: 'Change due date' });
  await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'due' } });
  await fireEvent.press(screen.getByTestId(T.changeDue));
  // Assigned to me as a Viewer: I may move the date, not take it off (KD-77).
  expect(mockPresent).toHaveBeenCalledWith({
    kind: 'due',
    valueMs: noon(today),
    hasTime: false,
    keepDate: true,
  });
  await act(async () => mockDueSheet.apply?.('due', noon(otherDay), false));
  expect(setDate).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'r' }),
    'due',
    noon(otherDay),
    false,
    noon(today),
  );
});

it('a repeating task keeps its place: no dragging, no "Change due date" (KD-86)', async () => {
  const recurrence = { freq: 'weekly', byWeekday: ['fri'], seriesId: 'r' } as never;
  show([makeTask({ id: 'r', projectId: 'home', recurrence })]);
  await render(<MyTasksScreen />);
  expect(gestures(T.row('r')).pan?.enabled).toBe(false);
  await hold(T.row('r'));
  expect(screen.getByTestId(TestIds.taskMenu.open)).toBeOnTheScreen();
  expect(screen.queryByTestId(T.changeDue)).toBeNull();
});

it('"Add task" and "+" use the chosen day', async () => {
  show([makeTask()]);
  await render(<MyTasksScreen />);
  expect(lastFab()).toEqual({ dueMs: noon(today) });
  await fireEvent.press(screen.getByTestId(T.day(otherDay)));
  expect(screen.getByTestId(T.nothingDue)).toBeOnTheScreen();
  expect(lastFab()).toEqual({ dueMs: noon(otherDay) });
  await fireEvent.press(screen.getByTestId(T.addTask));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/project/new-task',
    params: { dueMs: String(noon(otherDay)) },
  });
  await act(async () => useMyTasksOptions.getState().setView('me', 'list'));
  expect(lastFab()).toBeUndefined();
});

it('shows the tasks of the List: no subtask under its parent (KD-99), completed with "All"', async () => {
  const under = { parentId: 'h1', ancestorIds: ['h1'] };
  show([
    makeTask({ id: 'h1', title: 'Paint wall', dueAt: ts(noon(otherDay)) as never }),
    // With a date of its own, on another day than its parent.
    makeTask({ id: 'sub', title: 'Buy paint', ...under }),
    makeTask({ id: 'orphan', title: 'Tidy up', parentId: 'x', ancestorIds: ['x'] }),
    makeTask({ id: 'old', title: 'Old one', statusCategory: 'done', columnId: 'done' }),
  ]);
  await render(<MyTasksScreen />);
  expect(rows()).toEqual([T.row('orphan')]);
  await act(async () => useMyTasksOptions.getState().set('me', { showCompleted: true }));
  expect(rows().sort()).toEqual([T.row('old'), T.row('orphan')]);
  await fireEvent.changeText(screen.getByTestId(bar.input), 'buy paint');
  expect(rows()).toEqual([T.row('sub')]);
});

it('keeps the month when a search leaves nothing; the first run has its own state', async () => {
  show([makeTask()]);
  const view = await render(<MyTasksScreen />);
  await fireEvent.press(screen.getByTestId(T.day(otherDay)));
  await fireEvent.changeText(screen.getByTestId(bar.input), 'nothing like this');
  expect(screen.getByTestId(TestIds.myTasksList.noMatch)).toBeOnTheScreen();
  expect(screen.queryByTestId(T.agendaTitle)).toBeNull();
  expect(screen.getByTestId(T.day(otherDay))).toBeSelected();
  await fireEvent.press(screen.getByText('Clear search'));
  expect(screen.getByTestId(T.day(otherDay))).toBeSelected();
  expect(screen.getByTestId(T.nothingDue)).toBeOnTheScreen();
  show([]);
  await view.rerender(<MyTasksScreen />);
  expect(screen.getByTestId(TestIds.myTasksList.addFirstTask)).toBeOnTheScreen();
  expect(screen.queryByTestId(T.view)).toBeNull();
});

it('draws only the rows near the screen (500 tasks, 50 projects)', async () => {
  const projects = Array.from({ length: 50 }, (_, i) =>
    makeProject({ id: `p${i}`, name: `Project ${i}`, ownerId: 'amit' }),
  );
  show(
    Array.from({ length: 500 }, (_, i) =>
      makeTask({
        id: `n${i}`,
        projectId: `p${i % 50}`,
        title: `Task ${String(i).padStart(3, '0')}`,
        ...(i < 250 ? {} : { dueAt: null }),
      }),
    ),
    projects,
  );
  await render(<MyTasksScreen />);
  expect(rows()).toContain(T.row('n0'));
  expect(rows().length).toBeLessThanOrEqual(40);
  expect(screen.getByLabelText(/250 tasks/)).toBeOnTheScreen();
  // Every task is assigned to me: no role was asked for.
  expect(m.useProjectRole.mock.calls.every(([p]) => !p)).toBe(true);
});
