/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { MyTasksScreen } from './my-tasks-screen';
import { useMyTasksOptions } from '../stores/my-tasks-options';

/**
 * KD-68: Board, Table and Calendar draw from what List already listens to. With the real data layer on a Firestore
 * that writes down every listener; a listener per project made one change wait seconds (KD-59).
 */

type MockTarget = { path: string; parts: string[] };
type MockNext = (snapshot: unknown) => void;
/** Every listener ever started, by path ("group:tasks" for a query over all projects). */
const mockStarted: string[] = [];
const mockProjects = Array.from({ length: 30 }, (_, i) => `p${i}`);

jest.mock('@react-native-firebase/firestore', () => {
  const docs = ({ path, parts }: MockTarget) => {
    if (path === 'group:tasks' && !parts.includes('limit'))
      return mockProjects.map((p) => ({
        id: `t-${p}`,
        path: `projects/${p}/tasks/t-${p}`,
        data: { title: `Task ${p}`, assigneeIds: ['me'], statusCategory: 'open', columnId: 'todo' },
      }));
    if (path === 'projects')
      return mockProjects.map((p) => ({
        id: p,
        path: `projects/${p}`,
        data: { name: `Project ${p}`, key: 'P', ownerId: 'amit', memberIds: ['me', 'amit'] },
      }));
    return [];
  };
  const metadata = { hasPendingWrites: false, fromCache: false };
  return {
    ...Object.fromEntries(
      ['setDoc', 'updateDoc', 'deleteDoc', 'addDoc', 'getDoc', 'getDocs', 'writeBatch'].map((k) => [
        k,
        jest.fn(),
      ]),
    ),
    serverTimestamp: () => 0,
    collection: (_db: unknown, path: string): MockTarget => ({ path, parts: [] }),
    collectionGroup: (_db: unknown, id: string): MockTarget => ({ path: `group:${id}`, parts: [] }),
    doc: (_db: unknown, path: string): MockTarget => ({ path, parts: [] }),
    query: (q: MockTarget, ...parts: string[]): MockTarget => ({
      path: q.path,
      parts: [...q.parts, ...parts],
    }),
    where: () => 'where',
    orderBy: () => 'orderBy',
    limit: () => 'limit',
    onSnapshot: (target: MockTarget, ...args: unknown[]) => {
      mockStarted.push(target.path);
      const next = args.find((a) => typeof a === 'function') as MockNext;
      const isDoc = target.path.split('/').length % 2 === 0;
      next(
        isDoc
          ? { id: 'me', exists: () => true, data: () => ({ role: 'member' }), metadata }
          : {
              metadata,
              docs: docs(target).map((d) => ({
                id: d.id,
                ref: { path: d.path },
                data: () => d.data,
                metadata,
              })),
            },
      );
      return () => undefined;
    },
  };
});
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@react-native-firebase/storage', () => ({}));
jest.mock('@react-native-firebase/functions', () => ({}));
jest.mock('@react-native-firebase/database', () => ({}));
jest.mock(
  'react-native-reanimated',
  () => require('@/features/tasks/__fixtures__/stubs').reanimatedStub,
);
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: () => null,
  ActionSheet: require('@/features/tasks/__fixtures__/stubs').ActionSheetStub,
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('expo-localization', () => ({
  ...jest.requireActual('expo-localization'),
  getCalendars: () => [{ firstWeekday: 2 }],
}));
jest.mock(
  'react-native-gesture-handler',
  () => require('@/features/tasks/__fixtures__/stubs').gestureHandlerStub,
);
jest.mock(
  'react-native-worklets',
  () => require('@/features/tasks/__fixtures__/stubs').workletsStub,
);
jest.mock('@/features/members/components/people-picker', () => ({ PeoplePicker: () => null }));
jest.mock('@/features/members/data/invites', () => ({}));
jest.mock('@/features/inbox/components/welcome-card', () => ({ WelcomeCard: () => null }));
jest.mock('@/features/tasks/components/new-task-fab', () => ({ NewTaskFab: () => null }));
jest.mock('@/features/bulk', () => ({
  ...jest.requireActual('@/features/bulk/rows'),
  SelectionContext: jest.requireActual('@/features/bulk/selection').SelectionContext,
  BulkBar: () => null,
  SelectButton: () => null,
}));

it('switching between List, Board, Table and Calendar starts no task listener', async () => {
  useAuthStore.setState({ pid: 'me' });
  await render(<MyTasksScreen />);
  expect(screen.getByTestId(TestIds.myTasksList.list)).toBeOnTheScreen();
  // The two of My Tasks: open, and the 50 latest completed ones.
  const taskListeners = () => mockStarted.filter((path) => /(^group:|\/)tasks\b/.test(path));
  expect(taskListeners()).toEqual(['group:tasks', 'group:tasks']);
  const before = mockStarted.length;

  const choose = async (view: string) => {
    await fireEvent.press(screen.getByTestId(TestIds.myTasksList.moreButton));
    await fireEvent.press(screen.getByTestId(view));
  };
  await choose(TestIds.project.viewBoard);
  expect(screen.getByTestId(TestIds.myTasksList.board)).toBeOnTheScreen();
  expect(screen.getByText('Project p0 · 1')).toBeOnTheScreen();
  await choose(TestIds.project.viewList);
  await choose(TestIds.project.viewBoard);

  expect(taskListeners()).toHaveLength(2);
  // Only my role, and only for the columns that are drawn.
  const roles = new Set(mockStarted.slice(before));
  expect(roles.size).toBeGreaterThan(0);
  expect(roles.size).toBeLessThanOrEqual(4);
  for (const path of roles) expect(path).toMatch(/^projects\/p\d+\/members\/me$/);

  // The Table: tasks assigned to me need no role; editing one reads the role in its project.
  const beforeTable = mockStarted.length;
  await choose(TestIds.views.table);
  expect(screen.getByTestId(TestIds.table.row('t-p0'))).toBeOnTheScreen();
  expect(mockStarted.slice(beforeTable)).toEqual([]);
  await fireEvent.press(
    screen.getByTestId(TestIds.table.cell('t-p3', 'priority'), { includeHiddenElements: true }),
  );
  expect(mockStarted.slice(beforeTable)).toEqual(['projects/p3/members/me']);

  // The Calendar: the same, and the menu of a row reads the role in its project only.
  await choose(TestIds.project.viewList);
  const beforeCalendar = mockStarted.length;
  await choose(TestIds.views.calendar);
  expect(screen.getByTestId(TestIds.myTasksList.calendar)).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId(TestIds.calendar.noDate));
  const row = screen.getByTestId(TestIds.calendar.noDateRow('t-p5'));
  expect(mockStarted.slice(beforeCalendar)).toEqual([]);
  await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'menu' } });
  expect(screen.getByTestId(TestIds.calendar.changeDue)).toBeOnTheScreen();
  expect(mockStarted.slice(beforeCalendar)).toEqual(['projects/p5/members/me']);
  await choose(TestIds.project.viewList);
  expect(taskListeners()).toHaveLength(2);
  await act(async () => useMyTasksOptions.setState({ views: {} }));
});
