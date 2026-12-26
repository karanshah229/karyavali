/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { TextInput } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import { SearchScreen } from './search-screen';
import { requestSearchFocus } from '../focus-request';
import { useRecentSearches } from '../stores/recent-searches';

const mockPush = jest.fn();
jest.mock('@/features/members/components/people-picker', () => ({ PeoplePicker: () => null }));
jest.mock('@/features/members/data/invites', () => ({}));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@shopify/flash-list', () =>
  require('@/features/tasks/__fixtures__/stubs').flashListStub(),
);
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
// The sheets render their content inline (the real one needs a presented portal).
jest.mock('@/components/ui/sheet', () => {
  const R = require('react');
  return {
    Sheet: R.forwardRef(({ children }: { children: React.ReactNode }, _ref: unknown) => children),
  };
});
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => {
    const names: Record<string, string> = { amit: 'Amit Shah' };
    const get = (id: string) => ({
      personId: id,
      name: names[id] ?? '…',
      avatarUrl: null,
      dormant: false,
      phoneE164: null,
    });
    return { get, nameOf: (id: string) => get(id).name };
  },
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
  useVisibleCorpus: jest.fn(),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
  toggleComplete: jest.fn(),
}));

const m = data as jest.Mocked<typeof data>;

async function type(text: string) {
  await fireEvent.changeText(screen.getByTestId(TestIds.searchTab.input), text);
  await act(async () => {
    jest.advanceTimersByTime(200);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useRecentSearches.setState({ recent: [] });
  m.useVisibleCorpus.mockReturnValue({
    taskOnlyProjectIds: new Set(['shop']),
    projects: [makeProject(), makeProject({ id: 'shop', name: 'Shop', key: 'SHOP' })],
    tasks: [
      makeTask({ id: 'a', number: 12, title: 'Buy router' }),
      makeTask({
        id: 'b',
        number: 13,
        title: 'Return router box',
        statusCategory: 'done',
        columnId: 'done',
      }),
      makeTask({
        id: 'c',
        projectId: 'shop',
        number: 3,
        title: 'Pick up parcel',
        assigneeIds: ['me', 'amit'],
      }),
    ],
    loading: false,
  });
});

afterEach(() => jest.useRealTimers());

describe('SearchScreen (X1)', () => {
  it('shows the empty state before typing', async () => {
    await render(<SearchScreen />);
    expect(screen.getByTestId(TestIds.search.emptyTitle)).toHaveTextContent('Search your tasks');
  });

  it('finds tasks (Not done by default) and bolds the match', async () => {
    await render(<SearchScreen />);
    await type('rout');
    expect(screen.getByTestId(TestIds.searchTab.tasksSection)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.searchTab.taskRow('a'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.searchTab.taskRow('b'))).toBeNull();
    // The matched prefix is its own (bold) text run.
    expect(screen.getByText('rout')).toBeOnTheScreen();
    // F-6: the Show choice moved from chips into the Filter sheet.
    const filter = screen.getByTestId(TestIds.searchFilterBar.filter('search'));
    expect(filter).toHaveProp('accessibilityLabel', 'Filter');
    await fireEvent.press(filter);
    // The sheet's Done is spoken apart from the "Done" Show choice (a11y duplicate label).
    expect(screen.getByTestId(TestIds.filters.show)).toHaveProp(
      'accessibilityLabel',
      'Done, close filter',
    );
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.scope('all')));
    expect(screen.getByTestId(TestIds.searchTab.taskRow('b'))).toBeOnTheScreen();
    expect(filter).toHaveProp('accessibilityLabel', 'Filter, 1 on');
    await fireEvent.press(screen.getByTestId(TestIds.filters.reset));
    expect(screen.queryByTestId(TestIds.searchTab.taskRow('b'))).toBeNull();
  });

  it('sorts task results from the Sort sheet (F-6)', async () => {
    const corpus = m.useVisibleCorpus();
    m.useVisibleCorpus.mockReturnValue({
      ...corpus,
      tasks: [
        makeTask({ id: 'x', number: 1, title: 'Plan trip', dueAt: null }),
        makeTask({ id: 'y', number: 2, title: 'Plan party', dueAt: ts(Date.now() + 86_400_000) }),
      ],
    } as never);
    await render(<SearchScreen />);
    await type('plan');
    const order = () =>
      screen.getAllByTestId(/^search\.task-/).map((el) => el.props.testID as string);
    const sort = screen.getByTestId(TestIds.searchFilterBar.sort('search'));
    await fireEvent.press(sort);
    await fireEvent.press(screen.getByTestId(TestIds.searchTabBar.sort('due')));
    expect(order()).toEqual([TestIds.searchTab.taskRow('y'), TestIds.searchTab.taskRow('x')]);
    expect(sort).toHaveProp('accessibilityLabel', 'Sort, Due date');
  });

  it('focuses the search box on request (re-tapping the Search tab, F-6)', async () => {
    const focus = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(() => {});
    await render(<SearchScreen />);
    await act(async () => requestSearchFocus());
    expect(focus).toHaveBeenCalled();
    focus.mockRestore();
  });

  it('matches projects and jumps to an exact ID', async () => {
    await render(<SearchScreen />);
    await type('home-12');
    expect(screen.getByTestId(TestIds.searchTab.goToId)).toHaveTextContent(/Go to HOME-12/);
    await type('home');
    expect(screen.getByTestId(TestIds.searchTab.projectRow('home'))).toBeOnTheScreen();
  });

  it('says when nothing matches', async () => {
    await render(<SearchScreen />);
    await type('zebra');
    expect(screen.getByTestId(TestIds.searchTab.noResults)).toHaveTextContent(
      'No results for "zebra"',
    );
  });

  it('remembers opened tasks and queries in Recent', async () => {
    await render(<SearchScreen />);
    await type('buy');
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.taskRow('a')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/project/[projectId]/task/[taskId]',
      params: { projectId: 'home', taskId: 'a' },
    });
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.clear));
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.getByTestId(TestIds.searchTab.recentHeader)).toBeOnTheScreen();
    expect(screen.getByLabelText('Open Buy router')).toBeOnTheScreen();
    expect(screen.getByLabelText('Search again for buy')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.recentClear));
    expect(useRecentSearches.getState().recent).toEqual([]);
  });

  it('covers tasks shared with me: assignee names match, task-only chip, never in PROJECTS', async () => {
    await render(<SearchScreen />);
    await type('amit');
    expect(screen.getByTestId(TestIds.searchTab.taskRow('c'))).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.collabMeta.searchTaskOnlyChip('c'))).toBeOnTheScreen();
    await type('shop');
    expect(screen.queryByTestId(TestIds.searchTab.projectRow('shop'))).toBeNull();
    expect(screen.getByTestId(TestIds.searchTab.taskRow('c'))).toBeOnTheScreen();
  });

  it('filters by project and assignee, and clears both (KD-90)', async () => {
    const F = TestIds.filters;
    await render(<SearchScreen />);
    await type('p');
    const button = () => screen.getByTestId(TestIds.searchFilterBar.filter('search'));
    await fireEvent.press(button());
    await fireEvent.press(screen.getByTestId(F.people.row));
    await fireEvent.press(screen.getByTestId(F.people.option('amit')));
    expect(screen.getByTestId(TestIds.searchTab.taskRow('c'))).toBeOnTheScreen();
    expect(button()).toHaveProp('accessibilityLabel', 'Filter, 1 on');
    await fireEvent.press(screen.getByTestId(F.projects.row));
    await fireEvent.press(screen.getByTestId(F.projects.option('home')));
    expect(screen.queryByTestId(TestIds.searchTab.taskRow('c'))).toBeNull();
    expect(button()).toHaveProp('accessibilityLabel', 'Filter, 2 on');
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.clearFilters));
    expect(screen.getByTestId(TestIds.searchTab.taskRow('c'))).toBeOnTheScreen();
    expect(button()).toHaveProp('accessibilityLabel', 'Filter');
  });
});
