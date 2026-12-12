/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { ProjectsScreen } from './projects-screen';

const mockSaved: { id: string; name: string; query: object; scope: string; projectId: null }[] = [];
const mockMove = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/stores/auth', () => ({
  useAuthStore: (sel: (s: { pid: string }) => unknown) => sel({ pid: 'me' }),
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('@/components/ui/action-sheet', () => ({ ActionSheet: () => null }));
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
  Facepile: () => null,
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
    useAllProjects: () => ({ data: projects, loading: false }),
    usePinLookup: () => ({ pins: [], projects: new Set(), tasks: new Set() }),
    useSearchCorpus: () => ({ tasks }),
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
