/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { taskKey, useLocalChanges } from '@/features/history/stores/local-changes';
import { useAuthStore } from '@/stores/auth';

import { TaskDetailScreen } from './task-detail-screen';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';

const mockPush = jest.fn();
const mockBack = jest.fn();
// Menu follow-ups normally wait for the sheet's close animation; run them at once in tests.
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  Stack: { Screen: require('../__fixtures__/stubs').StackScreenStub },
}));
// The real dialog animates with Reanimated; a plain stand-in keeps the test on behaviour.
jest.mock('@/components/ui/alert-dialog', () => require('../__fixtures__/stubs').alertDialogStub);
jest.mock(
  '@react-native-community/datetimepicker',
  () => require('../__fixtures__/stubs').dateTimePickerStub,
);
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('@/data', () => ({
  useTask: jest.fn(),
  useProject: jest.fn(),
  useSubtasks: jest.fn(() => ({ data: [], loading: false, error: null })),
  useTaskHistory: jest.fn(() => ({ data: [], loading: false, error: null })),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
  useTaskWriteErrors: jest.fn(() => []),
  useWriteErrors: { getState: () => ({ dismiss: jest.fn() }) },
  createTag: jest.fn(() => 'newTag'),
  updateTask: jest.fn(),
  setStatus: jest.fn(),
  toggleComplete: jest.fn(),
  createSubtask: jest.fn(() => 'sub1'),
  addChecklistItem: jest.fn(() => 'i9'),
  toggleChecklistItem: jest.fn(),
  editChecklistItem: jest.fn(),
  removeChecklistItem: jest.fn(),
  archiveTask: jest.fn(),
  unarchiveTask: jest.fn(),
  softDeleteTask: jest.fn(),
  restoreTask: jest.fn(),
  pinTask: jest.fn(),
  unpinTask: jest.fn(),
}));

const m = data as jest.Mocked<typeof data>;

function Screen() {
  return <TaskDetailScreen projectId="home" taskId="t1" />;
}

function setup(
  task: Partial<TaskDoc> | null,
  opts: { project?: ProjectDoc; missing?: boolean; subtasks?: TaskDoc[] } = {},
) {
  const t = task ? makeTask(task) : null;
  m.useTask.mockImplementation((_p, id) =>
    id === (t?.id ?? 't1')
      ? { data: t, loading: !t && !opts.missing, missing: !!opts.missing, error: null }
      : { data: null, loading: false, missing: false, error: null },
  );
  m.useProject.mockReturnValue({
    data: opts.project ?? makeProject(),
    loading: false,
    missing: false,
    error: null,
  });
  m.useSubtasks.mockReturnValue({ data: opts.subtasks ?? [], loading: false, error: null });
  return t;
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me', profile: { displayName: 'Karan', avatarUrl: null } });
  useLocalChanges.getState().reset();
});

describe('TaskDetailScreen (T3)', () => {
  it('shows the always-visible rows, short ID and status', async () => {
    setup({ priority: 'high', tagIds: ['t1'] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.shortId)).toHaveTextContent('HOME-12');
    expect(screen.getByText('Buy router')).toBeOnTheScreen();
    expect(screen.getByLabelText('Status: To do')).toBeOnTheScreen();
    expect(screen.getByLabelText('Due date: Add')).toBeOnTheScreen();
    expect(screen.getByLabelText('Priority: High')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tags: Errands')).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.task.startRow)).toBeNull();
    expect(screen.getByTestId(TestIds.task.footer)).toHaveTextContent(
      'Created by You · 3 Dec 2026',
    );
  });

  it('shows Pending instead of the ID while unsynced', async () => {
    setup({ number: null, pending: true });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.pendingChip)).toBeOnTheScreen();
    expect(screen.getByLabelText('Not synced yet')).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.task.shortId)).toBeNull();
  });

  it('marks an overdue due date with text, not colour alone', async () => {
    setup({ dueAt: ts(new Date(2020, 0, 3, 12).getTime()) });
    await render(<Screen />);
    expect(screen.getByText('Overdue')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Due date: .*, overdue$/)).toBeOnTheScreen();
  });

  it('changes status from the status menu and records it for History', async () => {
    // Offline (served from cache): the local History entry waits for sync.
    const task = setup({ fromCache: true });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.statusPill));
    await fireEvent.press(screen.getByTestId(TestIds.task.statusOption('doing')));
    expect(m.setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'home' }),
      task,
      'doing',
    );
    expect(useLocalChanges.getState().byTask[taskKey('home', 't1')]?.[0]).toMatchObject({
      type: 'status_moved',
      meta: { oldName: 'To do', newName: 'Doing' },
    });
  });

  it('sets priority from the priority menu (None clears it)', async () => {
    setup({ priority: 'low' });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityRow));
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityOption('urgent')));
    expect(m.updateTask).toHaveBeenCalledWith('home', 't1', { priority: 'urgent' });
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityRow));
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityOption('none')));
    expect(m.updateTask).toHaveBeenLastCalledWith('home', 't1', { priority: null });
  });

  it('applies a date preset from the date sheet', async () => {
    setup({});
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.dueRow));
    await fireEvent.press(screen.getByTestId(TestIds.datePicker.tomorrow));
    expect(m.updateTask).toHaveBeenCalledWith(
      'home',
      't1',
      expect.objectContaining({ dueHasTime: false, dueAt: expect.any(Number) }),
    );
  });

  it('edits the title in place and restores an empty one with a message', async () => {
    setup({});
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.title));
    const input = screen.getByTestId(TestIds.task.titleInput);
    await fireEvent.changeText(input, '   ');
    await fireEvent(input, 'blur');
    expect(screen.getByText('A task needs a title.')).toBeOnTheScreen();
    expect(m.updateTask).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.task.title));
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Buy mesh router');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    expect(m.updateTask).toHaveBeenCalledWith('home', 't1', { title: 'Buy mesh router' });
  });

  it('adds a checklist item through Add details', async () => {
    setup({});
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.task.checklistHeader)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    await fireEvent.press(screen.getByText('Checklist'));
    const input = screen.getByTestId(TestIds.task.addItemInput);
    await fireEvent.changeText(input, 'Check cable');
    await fireEvent(input, 'submitEditing');
    expect(m.addChecklistItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      'Check cable',
    );
  });

  it('toggles a checklist item with a square checkbox', async () => {
    setup({ checklist: [{ id: 'i1', text: 'Milk', done: false }] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.checklistHeader)).toHaveTextContent(
      'Checklist · 0 of 1',
    );
    const box = screen.getByTestId(TestIds.task.checklistCheckbox('i1'));
    expect(box).not.toBeChecked();
    await fireEvent.press(box);
    expect(m.toggleChecklistItem).toHaveBeenCalled();
  });

  it('lists subtasks and opens one', async () => {
    const sub = makeTask({
      id: 's1',
      number: 13,
      title: 'Pick a model',
      parentId: 't1',
      ancestorIds: ['t1'],
    });
    setup({}, { subtasks: [sub] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.subtasksHeader)).toHaveTextContent('Subtasks · 0 of 1');
    await fireEvent.press(screen.getByTestId(TestIds.task.subtaskRow('s1')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/project/[projectId]/task/[taskId]',
      params: { projectId: 'home', taskId: 's1' },
    });
  });

  it('stops adding subtasks at depth 3', async () => {
    const sub = makeTask({ id: 's1', title: 'Deep child', ancestorIds: ['a', 'b', 't1'] });
    setup({ ancestorIds: ['a', 'b'], parentId: 'b' }, { subtasks: [sub] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.depthNote)).toHaveTextContent(
      'Subtasks can go 3 levels deep.',
    );
    expect(screen.queryByTestId(TestIds.task.addSubtask)).toBeNull();
  });

  it('deletes after confirmation and goes back', async () => {
    setup({});
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuDelete));
    await fireEvent.press(await screen.findByTestId(TestIds.task.deleteConfirm));
    expect(m.softDeleteTask).toHaveBeenCalledWith('home', 't1');
    expect(mockBack).toHaveBeenCalled();
  });

  it('archives from the menu and goes back; archived tasks are read-only with Unarchive', async () => {
    setup({});
    const { unmount } = await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuArchive));
    expect(m.archiveTask).toHaveBeenCalledWith('home', 't1');
    expect(mockBack).toHaveBeenCalled();
    await unmount();

    setup({ archived: true });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.archivedBanner)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.dueRow)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(TestIds.task.unarchive));
    expect(m.unarchiveTask).toHaveBeenCalledWith('home', 't1');
  });

  it('pins and copies the task ID from the menu', async () => {
    setup({});
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuPin));
    expect(m.pinTask).toHaveBeenCalledWith('home', 't1', []);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuCopyId));
    expect(require('expo-clipboard').setStringAsync).toHaveBeenCalledWith('HOME-12');
  });

  it('shows the sync error row with Copy my changes and Dismiss', async () => {
    setup({});
    m.useTaskWriteErrors.mockReturnValue([
      {
        id: 'e1',
        label: 'Edit task',
        projectId: 'home',
        taskId: 't1',
        code: 'permission-denied',
        at: 1,
      },
    ]);
    await render(<Screen />);
    expect(screen.getByText("Couldn't save your changes.")).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.syncErrorCopy)).toBeOnTheScreen();
    m.useTaskWriteErrors.mockReturnValue([]);
  });

  it('shows a skeleton while loading, an empty state when missing, and the deleted state', async () => {
    setup(null);
    const r1 = await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.skeleton)).toBeOnTheScreen();
    await r1.unmount();

    setup(null, { missing: true });
    const r2 = await render(<Screen />);
    expect(screen.getByText("This task isn't available")).toBeOnTheScreen();
    await r2.unmount();

    setup({ deletedAt: ts(new Date(2026, 11, 3).getTime()) });
    await render(<Screen />);
    expect(screen.getByText('This task was deleted')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.restore));
    expect(m.restoreTask).toHaveBeenCalledWith('home', 't1');
  });

  it('renders History sentences from audit events', async () => {
    setup({});
    m.useTaskHistory.mockReturnValue({
      data: [
        {
          id: 'a1',
          at: ts(Date.now() - 120_000),
          actorId: 'me',
          actorKind: 'user',
          type: 'field_changed',
          field: 'priority',
          old: 'low',
          new: 'high',
          meta: null,
        },
      ],
      loading: false,
      error: null,
    });
    await render(<Screen />);
    expect(screen.getByLabelText(/^You changed priority from Low to High, /)).toBeOnTheScreen();
    m.useTaskHistory.mockReturnValue({ data: [], loading: false, error: null });
  });
});
