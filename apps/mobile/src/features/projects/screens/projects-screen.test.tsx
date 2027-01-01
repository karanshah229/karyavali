/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { ProjectsScreen } from './projects-screen';

const mockSaved: { id: string; name: string; query: object; scope: string; projectId: null }[] = [];
const mockMove = jest.fn();
type Shared = { projects: object[]; tasks: object[]; leavable: Set<string> };
const NONE: Shared = { projects: [], tasks: [], leavable: new Set() };
let mockShared = NONE;
const mockMenu = jest.fn();
/** Projects whose open tasks are not known yet. */
const mockUnknown = new Set<string>();
const mockExtra: object[] = [];

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/stores/auth', () => ({
  useAuthStore: (sel: (s: { pid: string }) => unknown) => sel({ pid: 'me' }),
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('@/components/ui/action-sheet', () => ({
  ActionSheet: (p: { open: boolean; actions?: { key: string }[] }) => {
    if (p.open) mockMenu(p.actions?.map((a) => a.key));
    return null;
  },
}));
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/components/ui/sheet-queue', () => ({ runAfterSheetsClose: (fn: () => void) => fn() }));
// The sheets render their content inline (the real one needs a presented portal).
jest.mock('@/components/ui/sheet', () => {
  const R = require('react');
  return {
    Sheet: R.forwardRef(({ children }: { children: React.ReactNode }, _ref: unknown) => children),
  };
});
jest.mock('@/features/board/components/saved-filter-dialogs', () => ({
  useSavedFilterManager: () => ({ element: null, openSave: jest.fn(), openManage: jest.fn() }),
}));
jest.mock('@/features/members', () => ({
  Facepile: ({ testID }: { testID: string }) => {
    const { View } = require('react-native');
    return <View testID={testID} />;
  },
  membersHref: (id: string) => `/members/${id}`,
}));
jest.mock('@/data/saved-filters', () => ({
  useSavedFilters: () => ({ all: mockSaved, place: mockSaved, loading: false }),
  moveSavedFilterDoc: (...args: unknown[]) => mockMove(...args),
}));
jest.mock('@/data', () => {
  const { makeProject: mp, makeTask: mt, ts: t } = require('@/features/tasks/__fixtures__/tasks');
  const projects = [
    mp({ id: 'personal', name: 'Personal', personal: true, updatedAt: t(1) }),
    mp({ id: 'cafe', name: 'Café plans', memberIds: ['me', 'amit'], updatedAt: t(3) }),
    mp({ id: 'office', name: 'Office move', updatedAt: t(2) }),
  ];
  const tasks = [mt({ id: 'a', projectId: 'cafe', dueAt: t(Date.now() - 3 * 86_400_000) })];
  return {
    millis: (v: { toMillis(): number } | null) => v?.toMillis() ?? null,
    sortProjectsForList: (list: { archived: boolean }[]) => list.filter((p) => !p.archived),
    useAllProjects: () => ({
      data: mockExtra.length ? [...projects, ...mockExtra] : projects,
      loading: false,
    }),
    usePinLookup: () => ({ pins: [], projects: new Set(), tasks: new Set() }),
    useOpenProjectsTasks: () => tasks,
    useOpenTasksKnown: () => (id: string) => !mockUnknown.has(id),
    useSharedProjects: () => mockShared,
    archiveProject: jest.fn(),
    leaveProject: jest.fn(),
    pinProject: jest.fn(),
    unpinProject: jest.fn(),
  };
});

const rows = () =>
  screen
    .queryAllByTestId(/^projects\.row-/)
    .map((el) => el.props.testID as string)
    .filter((id) => id !== TestIds.projects.personalRow);

describe('a project I only have tasks in (KD-79)', () => {
  const kitchen = makeProject({
    id: 'kitchen',
    name: 'Kitchen',
    ownerId: 'asha',
    memberIds: ['asha', 'amit'],
  });
  const task = (patch: object) => makeTask({ projectId: 'kitchen', ...patch });
  beforeEach(() => {
    mockShared = {
      leavable: new Set(),
      projects: [kitchen],
      tasks: [
        task({ id: 'a', assigneeIds: ['me'] }),
        task({ id: 'b', parentId: 'a' }),
        task({ id: 'c', parentId: 'a', statusCategory: 'done' }),
      ],
    };
  });
  afterEach(() => {
    mockShared = NONE;
  });

  it('is in the list with "Shared tasks" and the open tasks I can see, without its people', async () => {
    await render(<ProjectsScreen />);
    const row = screen.getByTestId(TestIds.projects.row('kitchen'));
    expect(row).toHaveProp('accessibilityLabel', 'Kitchen, Shared tasks · 2 open');
    expect(screen.getByTestId(TestIds.projectsList.sharedRow('kitchen'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.memberEntry.projectsFacepile('kitchen'))).toBeNull();
    expect(screen.getByTestId(TestIds.memberEntry.projectsFacepile('cafe'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.projectsList.sharedRow('cafe'))).toBeNull();
  });

  it('can be pinned; settings, members, leaving and archiving are not offered', async () => {
    await render(<ProjectsScreen />);
    await fireEvent(screen.getByTestId(TestIds.projects.row('kitchen')), 'longPress');
    expect(mockMenu).toHaveBeenLastCalledWith(['pin']);
    await fireEvent(screen.getByTestId(TestIds.projects.row('cafe')), 'longPress');
    expect(mockMenu).toHaveBeenLastCalledWith(expect.arrayContaining(['settings', 'members']));
  });

  it('KD-103: in it with own tasks only, without a task: 0 open, and it can be left', async () => {
    mockShared = { projects: [kitchen], tasks: [], leavable: new Set(['kitchen']) };
    await render(<ProjectsScreen />);
    const row = screen.getByTestId(TestIds.projects.row('kitchen'));
    expect(row).toHaveProp('accessibilityLabel', 'Kitchen, Shared tasks · 0 open');
    await fireEvent(row, 'longPress');
    expect(mockMenu).toHaveBeenLastCalledWith(['pin', 'leave']);
  });
});

describe('the number of open tasks', () => {
  afterEach(() => {
    mockUnknown.clear();
    mockShared = NONE;
  });
  const label = (id: string) =>
    screen.getByTestId(TestIds.projects.row(id)).props.accessibilityLabel as string;

  it('is left out until the open tasks are known, never shown as 0', async () => {
    mockUnknown.add('cafe').add('kitchen');
    mockShared = { ...NONE, projects: [makeProject({ id: 'kitchen', name: 'Kitchen' })] };
    const view = await render(<ProjectsScreen />);
    expect(label('cafe')).toMatch(/^Café plans, updated /);
    expect(label('kitchen')).toBe('Kitchen, Shared tasks');
    // Known, and really none.
    expect(label('office')).toMatch(/^Office move, 0 open · updated /);
    mockUnknown.clear();
    await view.rerender(<ProjectsScreen key="known" />);
    expect(label('cafe')).toMatch(/^Café plans, 1 open · updated /);
  });

  it('is 0 at once for a project that never had a task', async () => {
    mockUnknown.add('new');
    mockShared = NONE;
    mockExtra.push(makeProject({ id: 'new', name: 'New', nextNumber: 1 }));
    await render(<ProjectsScreen />);
    mockExtra.length = 0;
    expect(label('new')).toMatch(/^New, 0 open/);
  });
});

describe('ProjectsScreen bar (F-5k)', () => {
  beforeEach(() => {
    mockSaved.length = 0;
    mockMove.mockClear();
  });

  it('searches project names and shows a no-match state with Clear filters', async () => {
    await render(<ProjectsScreen />);
    const input = screen.getByTestId(TestIds.searchFilterBar.input('projects'));
    await fireEvent.changeText(input, 'cafe');
    expect(rows()).toEqual([TestIds.projects.row('cafe')]);
    await fireEvent.changeText(input, 'zebra');
    expect(screen.getByTestId(TestIds.projectsListBar.noMatch)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.projectsListBar.clearFilters));
    expect(screen.getByTestId(TestIds.projects.personalRow)).toBeOnTheScreen();
    expect(rows()).toHaveLength(2);
  });

  it('filters from the sheet and sorts by name', async () => {
    await render(<ProjectsScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.searchFilterBar.filter('projects')));
    await fireEvent.press(screen.getByTestId(TestIds.projectsListBar.due('overdue')));
    expect(rows()).toEqual([TestIds.projects.row('cafe')]);
    expect(screen.getByTestId(TestIds.searchFilterBar.filter('projects'))).toHaveProp(
      'accessibilityLabel',
      'Filter, 1 on',
    );
    await fireEvent.press(screen.getByTestId(TestIds.filters.reset));
    await fireEvent.press(screen.getByTestId(TestIds.projectsListBar.sort('name')));
    expect(rows()).toEqual([TestIds.projects.row('cafe'), TestIds.projects.row('office')]);
    expect(screen.getByTestId(TestIds.searchFilterBar.sort('projects'))).toHaveProp(
      'accessibilityLabel',
      'Sort, Name',
    );
  });

  it('applies a saved view, clears it on a second tap and moves it', async () => {
    mockSaved.push(
      {
        id: 'v1',
        name: 'Shared',
        query: { projectKinds: ['shared'] },
        scope: 'projects',
        projectId: null,
      },
      {
        id: 'v2',
        name: 'Solo',
        query: { projectKinds: ['solo'] },
        scope: 'projects',
        projectId: null,
      },
    );
    await render(<ProjectsScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.searchFilterBar.savedItem('v1')));
    expect(rows()).toEqual([TestIds.projects.row('cafe')]);
    expect(screen.getByTestId(TestIds.searchFilterBar.filter('projects'))).toHaveProp(
      'accessibilityLabel',
      'Filter, saved filter Shared on',
    );
    await fireEvent.press(screen.getByTestId(TestIds.searchFilterBar.savedItem('v1')));
    expect(rows()).toHaveLength(2);
    await fireEvent.press(screen.getByTestId(TestIds.searchFilterBar.savedDown('v1')));
    expect(mockMove).toHaveBeenCalledWith(mockSaved, { id: 'v1' }, 'down');
  });
});
