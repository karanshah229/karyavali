/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { moveTaskToProject } from '@/data';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { useBulkMove } from './use-bulk-move';
import { startJob } from '../data/bulk-jobs';
import { createSelection } from '../selection';

import type { BulkTask } from '../data/bulk-write';

jest.mock('@/data', () => ({ moveTaskToProject: jest.fn() }));
jest.mock('../data/bulk-write', () => ({}));
jest.mock('../data/bulk-jobs', () => ({
  jobToastId: (id: string) => `job-${id}`,
  forgetJob: jest.fn(),
  startJob: jest.fn(),
}));
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({
  toast: (text: string, o?: unknown) => mockToast(text, o),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ name: `Name ${id}` }) }),
}));
jest.mock('@/features/board/components/project-picker-sheet', () => {
  const { Text: T } = require('react-native');
  const R = require('react');
  const { makeProject: make } = require('@/features/tasks/__fixtures__/tasks');
  return {
    ProjectPickerSheet: (p: {
      open: boolean;
      many?: { about: string };
      onPickMove(project: unknown): void;
    }) =>
      p.open
        ? R.createElement(
            T,
            {
              testID: 'garden',
              onPress: () => p.onPickMove(make({ id: 'garden', name: 'Garden' })),
            },
            p.many?.about ?? 'one',
          )
        : null,
  };
});

const T = TestIds.bulk;
const home = makeProject();
const start = startJob as jest.Mock;
const single = moveTaskToProject as jest.Mock;
const item = (id: string, patch: Partial<TaskDoc> = {}): BulkTask => ({
  task: makeTask({ id, title: `Task ${id}`, ...patch }),
  project: home,
  role: 'owner',
});
const selection = createSelection();

function Harness({ items }: { items: readonly BulkTask[] }) {
  const { allowed, pick, element } = useBulkMove({
    items,
    selection,
    tasksIn: () => items.map((i) => i.task),
  });
  return (
    <>
      {allowed ? <Text testID="move" onPress={pick} /> : null}
      {element}
    </>
  );
}
async function moveToGarden(items: readonly BulkTask[]) {
  selection.setShown(items.map((i) => `${i.task.projectId}/${i.task.id}`));
  selection.selectAll();
  await render(<Harness items={items} />);
  await fireEvent.press(screen.getByTestId('move'));
  await fireEvent.press(screen.getByTestId('garden'));
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  start.mockImplementation((_request: unknown, _again: unknown, onId: (id: string) => void) => {
    onId('j1');
    return Promise.resolve({ ok: true });
  });
  single.mockResolvedValue({ ok: true, result: {} });
});

describe('useBulkMove (KD-62)', () => {
  it('asks, then hands the tasks to the server and stops selecting', async () => {
    await moveToGarden([item('a'), item('b'), item('c', { parentId: 'a', ancestorIds: ['a'] })]);
    expect(screen.getByText('Move 2 tasks to Garden?')).toBeOnTheScreen();
    expect(start).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(T.confirm));
    expect(start.mock.calls[0]?.[0]).toEqual({
      action: 'move',
      projectId: home.id,
      toProjectId: 'garden',
      taskIds: ['a', 'b'],
    });
    expect(mockToast.mock.calls[0]?.[0]).toBe('Moving 0 of 2 tasks to Garden');
    expect(selection.store.getState().active).toBe(false);
  });

  it('keeps the selection on Cancel', async () => {
    await moveToGarden([item('a'), item('b')]);
    await fireEvent.press(screen.getByTestId(T.confirmCancel));
    expect(start).not.toHaveBeenCalled();
    expect(selection.store.getState().ids.size).toBe(2);
  });

  it('moves one task as from its own page', async () => {
    await moveToGarden([item('a')]);
    expect(screen.getByText('Move to Garden?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.confirm));
    await act(async () => {});
    expect(single).toHaveBeenCalledWith({
      projectId: home.id,
      taskId: 'a',
      toProjectId: 'garden',
    });
    expect(start).not.toHaveBeenCalled();
    expect(mockToast.mock.calls.at(-1)?.[0]).toBe('Moved to Garden');
  });

  it('says so when it could not start', async () => {
    start.mockImplementation((_request: unknown, _again: unknown, onId: (id: string) => void) => {
      onId('j1');
      return Promise.resolve({ ok: false, code: 'unavailable', network: true });
    });
    await moveToGarden([item('a'), item('b')]);
    await fireEvent.press(screen.getByTestId(T.confirm));
    await act(async () => {});
    expect(mockToast.mock.calls.at(-1)).toEqual([
      'Connect to the internet to move tasks.',
      expect.objectContaining({ id: 'job-j1' }),
    ]);
  });

  it('is not there for tasks of several projects, or none that can move', async () => {
    await render(<Harness items={[item('a'), item('b', { projectId: 'shop' })]} />);
    expect(screen.queryByTestId('move')).toBeNull();
    await render(<Harness items={[item('a', { archived: true })]} />);
    expect(screen.queryByTestId('move')).toBeNull();
  });
});
