/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Dimensions } from 'react-native';

import { projectPermissions, type Role } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { startBulkChange } from '@/features/bulk/data/bulk-write';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { ArchivedTasksScreen, DeletedTasksScreen } from './restore-lists';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ projectId: 'home' }),
}));
jest.mock('@/hooks/use-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/features/bulk/data/bulk-write', () => ({ startBulkChange: jest.fn() }));
jest.mock('@/features/bulk', () => ({
  ...jest.requireActual('@/features/bulk/rows'),
  ...jest.requireActual('@/features/bulk/selection'),
  ...jest.requireActual('@/features/bulk/components/restore-bar'),
  ...jest.requireActual('@/features/bulk/components/select-button'),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => ({
  ActionSheet: require('@/features/tasks/__fixtures__/stubs').ActionSheetStub,
}));
jest.mock('@/data', () => ({
  useProject: jest.fn(),
  useProjectRole: jest.fn(),
  useArchivedTasks: jest.fn(),
  useDeletedTasks: jest.fn(),
  restoreTask: jest.fn(),
  unarchiveTask: jest.fn(),
  taskDueMs: () => null,
  formatDueDate: () => '',
  millis: () => null,
}));

const m = data as jest.Mocked<typeof data>;
const started = startBulkChange as jest.Mock;
const A = TestIds.archivedTasks;
const D = TestIds.deletedTasks;
const B = TestIds.bulk;

function setup(
  role: Role,
  tasks: TaskDoc[],
  project: Partial<ProjectDoc> = {},
  /** The answer comes from what is stored on this device, not from the server. */
  fromCache = false,
) {
  const list = { data: tasks, loading: false, error: null, ...(fromCache ? { fromCache } : {}) };
  m.useProject.mockReturnValue({
    data: makeProject(project),
    loading: false,
    missing: false,
    error: null,
  });
  m.useProjectRole.mockReturnValue({
    role,
    permissions: projectPermissions(role),
    loading: false,
  });
  m.useArchivedTasks.mockReturnValue(list);
  m.useDeletedTasks.mockReturnValue(list);
}
const archived = (id: string) => makeTask({ id, title: `Task ${id}`, archived: true });
const deleted = (id: string, patch: Partial<TaskDoc> = {}) =>
  makeTask({ id, title: `Task ${id}`, deletedAt: {} as TaskDoc['deletedAt'], ...patch });

beforeEach(() => {
  jest.clearAllMocks();
  Dimensions.set({ window: { width: 390, height: 800, scale: 2, fontScale: 1 } });
  useAuthStore.setState({ pid: 'me' });
});

describe('Archived tasks (J9)', () => {
  it('holding selects, a tap ticks another, Restore brings both back at once', async () => {
    setup('member', [archived('a'), archived('b'), archived('c')]);
    await render(<ArchivedTasksScreen />);
    expect(screen.queryByTestId(B.selectButton('archived-tasks'))).toBeNull();
    await fireEvent.press(screen.getByTestId(A.row('a')));
    expect(mockPush).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId(A.row('a')), 'longPress');
    expect(screen.queryByTestId(A.restore('a'))).toBeNull();
    expect(screen.getByTestId(A.row('a'))).toBeChecked();
    await fireEvent.press(screen.getByTestId(A.row('b')));
    expect(screen.getByTestId(B.count)).toHaveTextContent('2 selected');
    expect(mockPush).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId(B.restore));
    const [request] = started.mock.calls[0] as [{ action: string; items: { task: TaskDoc }[] }];
    expect(request.action).toBe('unarchive');
    expect(request.items.map((i) => i.task.id)).toEqual(['a', 'b']);
    expect(screen.queryByTestId(B.bar)).toBeNull();
  });

  it('has a Select button on wide windows and Select all in More', async () => {
    Dimensions.set({ window: { width: 900, height: 800, scale: 2, fontScale: 1 } });
    setup('owner', [archived('a'), archived('b')]);
    await render(<ArchivedTasksScreen />);
    await fireEvent.press(screen.getByTestId(B.selectButton('archived-tasks')));
    expect(screen.getByTestId(B.restore)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(B.more));
    await fireEvent.press(screen.getByTestId(B.selectAll));
    expect(screen.getByTestId(B.count)).toHaveTextContent('2 selected');
  });

  it('is read-only for Viewers and in an archived project', async () => {
    Dimensions.set({ window: { width: 900, height: 800, scale: 2, fontScale: 1 } });
    setup('viewer', [archived('a')]);
    const view = await render(<ArchivedTasksScreen />);
    const readOnly = async () => {
      expect(screen.queryByTestId(A.restore('a'))).toBeNull();
      expect(screen.queryByTestId(B.selectButton('archived-tasks'))).toBeNull();
      await fireEvent(screen.getByTestId(A.row('a')), 'longPress');
      expect(screen.queryByTestId(B.bar)).toBeNull();
    };
    await readOnly();
    setup('owner', [archived('a')], { archived: true });
    await view.rerender(<ArchivedTasksScreen />);
    await readOnly();
  });
});

describe('Deleted tasks (J10)', () => {
  it('lets a Member restore one task from its row, or the only ticked one', async () => {
    setup('member', [deleted('a'), deleted('sub', { deletedWith: 'a' }), deleted('b')]);
    await render(<DeletedTasksScreen />);
    expect(screen.queryByTestId(D.nonOwner)).toBeNull();
    expect(screen.queryByTestId(D.row('sub'))).toBeNull();
    await fireEvent.press(screen.getByTestId(D.restore('a')));
    expect(m.restoreTask).toHaveBeenCalledWith('home', 'a');

    await fireEvent(screen.getByTestId(D.row('b')), 'longPress');
    await fireEvent.press(screen.getByTestId(B.restore));
    expect(m.restoreTask).toHaveBeenLastCalledWith('home', 'b');
    expect(started).not.toHaveBeenCalled();
    expect(screen.queryByTestId(B.bar)).toBeNull();
  });

  it('restores many as one change', async () => {
    setup('member', [deleted('a'), deleted('b')]);
    await render(<DeletedTasksScreen />);
    await act(async () =>
      screen.getByTestId(D.row('a')).props.onAccessibilityAction({
        nativeEvent: { actionName: 'select' },
      }),
    );
    await fireEvent.press(screen.getByTestId(D.row('b')));
    await fireEvent.press(screen.getByTestId(B.restore));
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ action: 'restore' }));
  });

  it('tells a Viewer who can restore', async () => {
    setup('viewer', [deleted('a')]);
    await render(<DeletedTasksScreen />);
    expect(screen.getByText('Only Owners and Members can restore tasks.')).toBeOnTheScreen();
    expect(screen.queryByTestId(D.restore('a'))).toBeNull();
  });
});

/**
 * Right after a page load a browser can show its stored version from before the last change for a
 * moment: the deleted task was there, gone, and there again once the server answered.
 */
describe.each([
  ['Archived tasks', ArchivedTasksScreen, archived, A],
  ['Deleted tasks', DeletedTasksScreen, deleted, D],
] as const)('%s while only this device has answered', (_name, Screen, make, ids) => {
  const count = () => screen.getByTestId(B.count);

  it('the only ticked task comes back ticked', async () => {
    setup('owner', [make('a')], {}, true);
    const view = await render(<Screen />);
    await fireEvent(screen.getByTestId(ids.row('a')), 'longPress');
    setup('owner', [], {}, true);
    await view.rerender(<Screen />);
    expect(count()).toHaveTextContent('0 selected');
    expect(screen.queryByTestId(ids.emptyTitle)).toBeNull();
    setup('owner', [make('a')]);
    await view.rerender(<Screen />);
    expect(count()).toHaveTextContent('1 selected');
    expect(screen.getByTestId(ids.row('a'))).toBeChecked();
  });

  it('a task that is really gone leaves the selection; the last one ends it', async () => {
    setup('owner', [make('a'), make('b')], {}, true);
    const view = await render(<Screen />);
    await fireEvent(screen.getByTestId(ids.row('a')), 'longPress');
    await fireEvent.press(screen.getByTestId(ids.row('b')));
    setup('owner', [make('b')], {}, true);
    await view.rerender(<Screen />);
    setup('owner', [make('b')]);
    await view.rerender(<Screen />);
    expect(count()).toHaveTextContent('1 selected');
    setup('owner', []);
    await view.rerender(<Screen />);
    expect(screen.queryByTestId(B.bar)).toBeNull();
    expect(screen.getByTestId(ids.emptyTitle)).toBeOnTheScreen();
  });
});
