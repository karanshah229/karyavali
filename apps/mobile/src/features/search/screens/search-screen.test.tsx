/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { SearchScreen } from './search-screen';
import { useRecentSearches } from '../stores/recent-searches';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@shopify/flash-list', () =>
  require('@/features/tasks/__fixtures__/stubs').flashListStub(),
);
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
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
    await fireEvent.press(screen.getByTestId(TestIds.searchTab.scope('all')));
    expect(screen.getByTestId(TestIds.searchTab.taskRow('b'))).toBeOnTheScreen();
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
});
