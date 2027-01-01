/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import type { ListState, ProjectDoc, TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useDefaultProjectStore } from '@/features/tasks/stores/default-project';

import { CopySheet } from './copy-sheet';
import { COPY_WAIT_MS } from '../hooks/use-copy-subtasks';
import { LS } from '../m3-strings';

let mockOnline = true;
let mockTasks: ListState<TaskDoc>;
let mockProjects: ProjectDoc[] = [];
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
  useProjects: () => ({ data: mockProjects, loading: false, error: null }),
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

describe('the notes about fields and tags the project does not have (KD-65)', () => {
  const field = (name: string) =>
    ({ name, type: 'number', options: [], order: 'a0', deletedAt: null }) as unknown as NonNullable<
      ProjectDoc['fieldDefs']
    >[string];
  const from = makeProject({ id: 'p', fieldDefs: { c: field('Cost'), h: field('Hours') } });
  const to = makeProject({
    id: 'w',
    name: 'Work',
    fieldDefs: { c2: field('Cost') },
    tags: { x: { name: 'errands', color: 'blue' } },
  });
  const full = { ...sub, fields: { c: 1, h: 2 }, tagIds: ['t1', 't2'] };

  beforeEach(() => {
    mockOnline = true;
    mockProjects = [from, to];
    mockTasks = { ...stored(task, full, deep), answered: true };
  });
  afterEach(() => {
    mockProjects = [];
  });

  it('name those of the subtasks, only while they are copied too', async () => {
    await render(sheet({ taskProject: from }));
    expect(screen.queryByTestId(T.fieldsNote)).toBeNull();
    expect(screen.queryByTestId(T.tagsNote)).toBeNull();

    await fireEvent.press(screen.getByTestId(T.project));
    await fireEvent.press(screen.getByTestId(T.projectOption('w')));
    expect(screen.getByTestId(T.fieldsNote)).toHaveTextContent(
      "Fields Work doesn't have are left out: Hours.",
    );
    expect(screen.getByTestId(T.tagsNote)).toHaveTextContent(
      'Tags not in Work are left out: Urgent.',
    );

    await fireEvent.press(screen.getByTestId(T.includeSubtasks));
    expect(screen.queryByTestId(T.fieldsNote)).toBeNull();
    expect(screen.queryByTestId(T.tagsNote)).toBeNull();
  });
});

describe('the Checklist switch (KD-65)', () => {
  const list = (...ids: string[]) =>
    ids.map((id) => ({ id, text: id, done: true })) as TaskDoc['checklist'];
  const show = async (own: string[], below: string[]) => {
    const main = { ...task, checklist: list(...own) };
    mockOnline = true;
    mockTasks = { ...stored(main, sub, { ...deep, checklist: list(...below) }), answered: true };
    await render(sheet({ task: main }));
  };

  it('is there for a checklist only a subtask has, while subtasks are copied too', async () => {
    await show([], ['a', 'b']);
    expect(screen.getByTestId(T.includeChecklist)).toHaveTextContent(/Checklist \(2\)/);
    await fireEvent.press(screen.getByTestId(T.includeChecklist));
    await fireEvent.press(screen.getByTestId(T.create));
    expect(data.copyTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeSubtasks: true, includeChecklist: false }),
    );

    await fireEvent.press(screen.getByTestId(T.includeSubtasks));
    expect(screen.queryByTestId(T.includeChecklist)).toBeNull();
  });

  it('counts the items of all tasks copied', async () => {
    await show(['x'], ['a', 'b']);
    expect(screen.getByTestId(T.includeChecklist)).toHaveTextContent(/Checklist \(3\)/);
    await fireEvent.press(screen.getByTestId(T.includeSubtasks));
    expect(screen.getByTestId(T.includeChecklist)).toHaveTextContent(/Checklist \(1\)/);
  });

  it('is not there without any checklist', async () => {
    await show([], []);
    expect(screen.queryByTestId(T.includeChecklist)).toBeNull();
  });
});

describe('the Assignees switch (KD-65)', () => {
  const home = makeProject({ id: 'p', name: 'Home', memberIds: ['me', 'amit'] });
  const inHome = "People who aren't Members of Home see only their own tasks there.";
  const show = async (own: string[], below: string[]) => {
    const main = { ...task, assigneeIds: own };
    mockOnline = true;
    mockTasks = { ...stored(main, { ...sub, assigneeIds: below }, deep), answered: true };
    await render(sheet({ task: main, taskProject: home }));
  };

  it('is there for people only a subtask has, while subtasks are copied too', async () => {
    await show([], ['zed']);
    expect(screen.getByTestId(T.includeAssignees)).toHaveTextContent(new RegExp(inHome));
    await fireEvent.press(screen.getByTestId(T.includeAssignees));
    await fireEvent.press(screen.getByTestId(T.create));
    expect(data.copyTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeSubtasks: true, includeAssignees: true }),
    );

    await fireEvent.press(screen.getByTestId(T.includeSubtasks));
    expect(screen.queryByTestId(T.includeAssignees)).toBeNull();
  });

  it('says so for people of a subtask who are not in the project', async () => {
    await show(['amit'], ['zed']);
    expect(screen.getByTestId(T.includeAssignees)).toHaveTextContent(new RegExp(inHome));
    await fireEvent.press(screen.getByTestId(T.includeSubtasks));
    expect(screen.getByTestId(T.includeAssignees)).not.toHaveTextContent(new RegExp(inHome));
  });

  it('is not there when nobody is assigned', async () => {
    await show([], []);
    expect(screen.queryByTestId(T.includeAssignees)).toBeNull();
  });
});

describe('where the copy goes (KD-101)', () => {
  const personal = makeProject({ id: 'personal_me', name: 'Personal', personal: true });
  const garden = makeProject({ id: 'garden', name: 'Garden' });
  const target = () => screen.getByTestId(T.project);
  beforeEach(() => {
    mockTasks = { ...stored(task), answered: true };
    mockProjects = [personal, project, garden];
  });
  afterEach(() => {
    mockProjects = [];
  });
  const setDefault = (id: string | null, loading = false) =>
    act(async () => useDefaultProjectStore.setState({ value: { id, loading } }));

  it("stays in the task's project when tasks can be added there", async () => {
    await setDefault('garden');
    await render(sheet());
    expect(target()).toHaveTextContent(/Home$/);
  });

  it('else goes to the Default project, or Personal, and nowhere before that is known', async () => {
    await setDefault(null, true);
    await render(sheet({ canEditHere: false }));
    expect(screen.getByTestId(T.create)).toBeDisabled();
    await setDefault('garden');
    expect(target()).toHaveTextContent(/Garden$/);
    expect(screen.getByTestId(T.create)).toBeEnabled();
    await setDefault(null);
    expect(target()).toHaveTextContent(/Personal$/);
  });
});
