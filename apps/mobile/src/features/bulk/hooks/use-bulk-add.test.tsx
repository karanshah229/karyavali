/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { useBulkCopy } from './use-bulk-copy';
import { useBulkLink } from './use-bulk-link';
import { startJob } from '../data/bulk-jobs';
import { createSelection } from '../selection';

import type { BulkTask } from '../data/bulk-write';

let mockProjects: ProjectDoc[] = [];
const mockSeen = jest.fn();
let mockOnline = true;
jest.mock('@/data', () => ({
  useProjects: () => ({ data: mockProjects }),
  useProjectRole: () => ({ permissions: { editTasks: true } }),
  markLinkedWarningSeen: () => mockSeen(),
}));
jest.mock('@/features/notifications/data/prefs', () => ({ usePrefs: () => ({ prefs: {} }) }));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
const mockPush = jest.fn();
jest.mock('@/hooks/use-router', () => ({ useRouter: () => ({ push: mockPush }) }));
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
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: (p: { open: boolean; children: React.ReactNode }) =>
    p.open ? p.children : null,
}));
jest.mock('@/features/projects/components/project-icon', () => ({ ProjectIcon: () => null }));
jest.mock('@/features/board/components/copy-sheet', () => {
  const { Text: T } = require('react-native');
  const R = require('react');
  return {
    CopySheet: (p: { open: boolean; onCopied(c: unknown): void }) =>
      p.open
        ? R.createElement(
            T,
            {
              testID: 'one-copy',
              onPress: () => p.onCopied({ projectId: 'home', taskId: 'new' }),
            },
            'one',
          )
        : null,
  };
});
jest.mock('@/features/board/components/project-picker-sheet', () => {
  const { Text: T } = require('react-native');
  const R = require('react');
  return {
    ProjectPickerSheet: (p: {
      open: boolean;
      mode: string;
      many?: { about: string; show: { own: string | null } };
      onClose(): void;
      onAdded(): void;
      onPickMove(project: unknown): void;
    }) =>
      p.open
        ? R.createElement(
            T,
            {
              testID: 'garden',
              onPress: () => {
                if (p.mode === 'add') p.onAdded();
                p.onClose();
                if (p.mode === 'move') p.onPickMove(mockProjects.find((x) => x.id === 'garden'));
              },
            },
            `${p.mode} ${p.many?.about} ${p.many?.show.own}`,
          )
        : null,
  };
});

const T = TestIds;
const home = makeProject({ memberIds: ['me', 'asha'] });
const garden = makeProject({ id: 'garden', name: 'Garden', tags: {}, memberIds: ['me', 'ben'] });
const start = startJob as jest.Mock;
const item = (id: string, patch: Partial<TaskDoc> = {}, o: Partial<BulkTask> = {}): BulkTask => ({
  task: makeTask({ id, title: `Task ${id}`, ...patch }),
  project: patch.projectId === 'garden' ? garden : home,
  role: 'owner',
  ...o,
});
const selection = createSelection();

/** Tasks on this phone that are not ticked. */
let others: TaskDoc[] = [];

function Harness({ items, which }: { items: readonly BulkTask[]; which: 'copy' | 'link' }) {
  const copy = useBulkCopy({
    items,
    selection,
    tasksIn: () => [...items.map((i) => i.task), ...others],
  });
  const link = useBulkLink({ items, selection });
  const { allowed, element } = which === 'copy' ? copy : link;
  return (
    <>
      {allowed ? <Text testID="go" onPress={which === 'copy' ? copy.open : link.pick} /> : null}
      {element}
    </>
  );
}
async function open(which: 'copy' | 'link', items: readonly BulkTask[]) {
  selection.setShown(items.map((i) => `${i.task.projectId}/${i.task.id}`));
  selection.selectAll();
  await render(<Harness items={items} which={which} />);
  await fireEvent.press(screen.getByTestId('go'));
}
const request = () => start.mock.calls[0]?.[0] as unknown;
const ref = (taskId: string, projectId = home.id) => ({ projectId, taskId });

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  others = [];
  mockProjects = [home, garden];
  useAuthStore.setState({ pid: 'me' });
  start.mockImplementation((_r: unknown, _again: unknown, onId: (id: string) => void) => {
    onId('j1');
    return Promise.resolve({ ok: true });
  });
});

describe('Make a copy of many (KD-63)', () => {
  it('hands the tasks and the choices to the server and stops selecting', async () => {
    await open('copy', [
      item('a', { assigneeIds: ['asha'] }),
      item('b'),
      item('c', { parentId: 'a', ancestorIds: ['a'] }),
    ]);
    // Subtask c goes along with a.
    expect(screen.getByText('Copy 2 tasks')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.copy.project));
    await fireEvent.press(screen.getByTestId(T.copy.projectOption('garden')));
    expect(
      screen.getByText("People who aren't Members of Garden see only their own tasks there."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.copy.create));
    expect(request()).toEqual({
      action: 'copy',
      toProjectId: 'garden',
      tasks: [ref('a'), ref('b')],
      copy: { subtasks: true, checklist: true, assignees: false },
    });
    expect(mockToast.mock.calls[0]?.[0]).toBe('Copying 0 of 2 tasks to Garden');
    expect(selection.store.getState().active).toBe(false);
  });

  it('without subtasks, a ticked subtask is copied by itself', async () => {
    await open('copy', [item('a'), item('c', { parentId: 'a', ancestorIds: ['a'] })]);
    await fireEvent(screen.getByTestId(T.copy.includeSubtasks), 'press');
    await fireEvent.press(screen.getByTestId(T.copy.create));
    expect(request()).toMatchObject({
      toProjectId: home.id,
      tasks: [ref('a'), ref('c')],
      copy: { subtasks: false },
    });
  });

  it('offers what only a subtask that is not ticked has (KD-65)', async () => {
    others = [
      makeTask({
        id: 's',
        parentId: 'a',
        ancestorIds: ['a'],
        assigneeIds: ['zed'],
        checklist: [{ id: 'k', text: 'Buy', done: false }] as TaskDoc['checklist'],
      }),
    ];
    await open('copy', [item('a', { subtaskCount: 1 }), item('b')]);
    expect(screen.getByTestId(T.copy.includeAssignees)).toHaveTextContent(/only their own tasks/);
    await fireEvent.press(screen.getByTestId(T.copy.includeChecklist));
    await fireEvent.press(screen.getByTestId(T.copy.includeSubtasks));
    expect(screen.queryByTestId(T.copy.includeChecklist)).toBeNull();
    expect(screen.queryByTestId(T.copy.includeAssignees)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.copy.includeSubtasks));
    await fireEvent.press(screen.getByTestId(T.copy.create));
    expect(request()).toMatchObject({
      copy: { subtasks: true, checklist: false, assignees: false },
    });
  });

  it('offers the choices when subtasks are not on this phone, not without subtasks', async () => {
    await open('copy', [item('a', { subtaskCount: 1 }), item('b')]);
    expect(screen.getByTestId(T.copy.includeChecklist)).toBeOnTheScreen();
    expect(screen.getByTestId(T.copy.includeAssignees)).toHaveTextContent(/only their own tasks/);
    await fireEvent.press(screen.getByTestId(T.copy.includeSubtasks));
    expect(screen.queryByTestId(T.copy.includeChecklist)).toBeNull();
    expect(screen.queryByTestId(T.copy.includeAssignees)).toBeNull();
  });

  it('offers neither when all subtasks are here and have none', async () => {
    others = [makeTask({ id: 's', parentId: 'a', ancestorIds: ['a'] })];
    await open('copy', [item('a', { subtaskCount: 1 }), item('b')]);
    expect(screen.queryByTestId(T.copy.includeChecklist)).toBeNull();
    expect(screen.queryByTestId(T.copy.includeAssignees)).toBeNull();
  });

  it('says what is skipped, and copies tasks of several projects, seen ones too', async () => {
    await open('copy', [
      item('a'),
      item('b', { projectId: 'garden' }, { role: 'viewer' }),
      item('m', { kind: 'mirror' }),
    ]);
    expect(screen.getByTestId(T.bulk.copyNote)).toHaveTextContent(/1 is skipped/);
    mockProjects = [home, garden];
    await fireEvent.press(screen.getByTestId(T.copy.project));
    await fireEvent.press(screen.getByTestId(T.copy.projectOption('garden')));
    await fireEvent.press(screen.getByTestId(T.copy.create));
    expect(request()).toMatchObject({ tasks: [ref('a'), ref('b', 'garden')] });
  });

  it('needs a connection, and says so', async () => {
    mockOnline = false;
    await open('copy', [item('a'), item('b')]);
    expect(screen.queryByTestId(T.bulk.copyOffline)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.copy.create));
    expect(screen.getByTestId(T.bulk.copyOffline)).toHaveTextContent(
      'Connect to the internet to copy tasks.',
    );
    expect(start).not.toHaveBeenCalled();
    expect(selection.store.getState().ids.size).toBe(2);
  });

  it('copies one task as from its own page', async () => {
    mockOnline = false;
    await open('copy', [item('a')]);
    await fireEvent.press(screen.getByTestId('one-copy'));
    expect(start).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(selection.store.getState().active).toBe(false);
  });
});

describe('Show many in another project (KD-63)', () => {
  it('shows the privacy alert once, then hands the tasks to the server', async () => {
    const items = [item('a'), item('c', { parentId: 'a', ancestorIds: ['a'] })];
    await open('link', items);
    expect(screen.getByText(`move 2 tasks ${home.id}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('garden'));
    expect(screen.getByText('Show these tasks in Garden?')).toBeOnTheScreen();
    expect(start).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(T.linkedWarning.add));
    expect(mockSeen).toHaveBeenCalledTimes(1);
    expect(request()).toEqual({
      action: 'link',
      toProjectId: 'garden',
      tasks: [ref('a'), ref('c')],
    });
    expect(mockToast.mock.calls[0]?.[0]).toBe('Adding 0 of 2 tasks to Garden');

    await fireEvent.press(screen.getByTestId('go'));
    await fireEvent.press(screen.getByTestId('garden'));
    expect(screen.queryByText('Show these tasks in Garden?')).toBeNull();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('says first which can not be shown there', async () => {
    await open('link', [
      item('a'),
      item('g', { projectId: 'garden' }),
      item('m', { kind: 'mirror' }),
    ]);
    await fireEvent.press(screen.getByTestId('garden'));
    expect(screen.getByText('Show 1 of 3 tasks in Garden?')).toBeOnTheScreen();
    expect(screen.getByText(/1 is in Garden already\. 1 is skipped/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.bulk.confirm));
    await fireEvent.press(screen.getByTestId(T.linkedWarning.add));
    expect(request()).toMatchObject({ tasks: [ref('a')] });
  });

  it('adds one task as from its own page', async () => {
    await open('link', [item('a')]);
    expect(screen.getByText('add undefined undefined')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('garden'));
    expect(start).not.toHaveBeenCalled();
    expect(selection.store.getState().active).toBe(false);
  });

  it('is not there without another project, or for tasks that can not be shown', async () => {
    mockProjects = [home];
    await render(<Harness items={[item('a')]} which="link" />);
    expect(screen.queryByTestId('go')).toBeNull();
    mockProjects = [home, garden];
    // Seen only through a task above it.
    const below = item('s', { assigneeIds: [], responsibleIds: ['asha'] }, { role: null });
    await render(<Harness items={[below]} which="link" />);
    expect(screen.queryByTestId('go')).toBeNull();
  });
});
