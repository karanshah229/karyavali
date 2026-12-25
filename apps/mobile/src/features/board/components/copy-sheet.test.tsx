/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import type { ListState, TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { CopySheet } from './copy-sheet';
import { COPY_WAIT_MS } from '../hooks/use-copy-subtasks';
import { LS } from '../m3-strings';

let mockOnline = true;
let mockTasks: ListState<TaskDoc>;
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => {
    const { View } = require('react-native');
    return open ? <View>{children}</View> : null;
  },
}));
jest.mock('@/data', () => ({
  copyTask: jest.fn(() => ({ projectId: 'p', taskId: 'copy' })),
  firstOpenTasks: () => [],
  useBoardTasks: (projectId: string | null) =>
    projectId ? mockTasks : { data: [], loading: true, error: null },
  useProjectRole: () => ({ permissions: { editTasks: true } }),
  useProjects: () => ({ data: [], loading: false, error: null }),
}));

const T = TestIds.copy;
const project = makeProject({ id: 'p', name: 'Home' });
const task = makeTask({ id: 't', projectId: 'p', title: 'Trip', subtaskCount: 1 });
const sub = makeTask({
  id: 's',
  projectId: 'p',
  parentId: 't',
  ancestorIds: ['t'],
  subtaskCount: 1,
});
const deep = makeTask({ id: 'd', projectId: 'p', parentId: 's', ancestorIds: ['t', 's'] });
const stored = (...tasks: TaskDoc[]) => ({ data: tasks, loading: false, error: null });
const nothingYet = { data: [], loading: true, error: null };

const sheet = (over: Partial<React.ComponentProps<typeof CopySheet>> = {}) => (
  <CopySheet
    open
    task={task}
    taskProject={project}
    canEditHere
    taskOnly={false}
    onClose={jest.fn()}
    onCopied={jest.fn()}
    {...over}
  />
);
const waits = () => {
  expect(screen.getByTestId(T.loadingSubtasks)).toBeTruthy();
  expect(screen.getByTestId(T.create)).toBeDisabled();
};
const ready = () => {
  expect(screen.queryByTestId(T.loadingSubtasks)).toBeNull();
  expect(screen.getByTestId(T.create)).toBeEnabled();
};
const copied = () => {
  const [request] = (data.copyTask as jest.Mock).mock.lastCall as [{ subtasks: TaskDoc[] }];
  return request.subtasks.map((s) => s.id);
};

describe('Make a copy waits for the subtasks (KD-65)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockOnline = true;
  });
  afterEach(() => jest.useRealTimers());

  it.each([
    ['nothing', nothingYet],
    ['a part of them', stored(task, sub)],
  ])('is not possible with %s loaded, then takes all of them', async (_, first) => {
    mockTasks = first;
    const view = await render(sheet());
    waits();
    await fireEvent(screen.getByTestId(T.titleInput), 'submitEditing');
    expect(data.copyTask).not.toHaveBeenCalled();

    mockTasks = { ...stored(task, sub, deep), answered: true };
    await view.rerender(sheet());
    ready();
    expect(screen.queryByTestId(T.subtasksNote)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.create));
    expect(copied()).toEqual(['s', 'd']);
  });

  it('goes on after 10 seconds, and says that some may be missing', async () => {
    mockTasks = stored(task, sub);
    await render(sheet());
    await act(async () => {
      jest.advanceTimersByTime(COPY_WAIT_MS - 1);
    });
    waits();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    ready();
    expect(screen.getByTestId(T.subtasksNote)).toHaveTextContent(LS.copy.someSubtasksMissing);
  });

  it('goes on when loading fails, and says so', async () => {
    mockTasks = { data: [], loading: false, error: 'permission-denied' };
    await render(sheet());
    ready();
    expect(screen.getByTestId(T.subtasksNote)).toHaveTextContent(LS.copy.someSubtasksMissing);
  });

  it('works offline at once; the note is there only when some are not stored here', async () => {
    mockOnline = false;
    mockTasks = stored(task, sub, deep);
    const view = await render(sheet());
    ready();
    expect(screen.queryByTestId(T.subtasksNote)).toBeNull();
    mockTasks = stored(task, sub);
    await view.rerender(sheet());
    ready();
    expect(screen.getByTestId(T.subtasksNote)).toBeTruthy();
  });

  it('offline with no answer at all also ends', async () => {
    mockOnline = false;
    mockTasks = nothingYet;
    await render(sheet());
    waits();
    await act(async () => {
      jest.advanceTimersByTime(COPY_WAIT_MS);
    });
    ready();
    expect(screen.getByTestId(T.subtasksNote)).toBeTruthy();
  });

  it('waits again when opened again', async () => {
    mockTasks = nothingYet;
    const view = await render(sheet());
    await act(async () => {
      jest.advanceTimersByTime(COPY_WAIT_MS);
    });
    ready();
    await view.rerender(sheet({ open: false }));
    await view.rerender(sheet());
    waits();
  });

  it('tells someone with access to this task only that subtasks stay behind', async () => {
    mockTasks = nothingYet;
    await render(sheet({ taskOnly: true }));
    ready();
    expect(screen.getByTestId(T.subtasksNote)).toHaveTextContent(LS.copy.noSubtasksHere);
  });
});
