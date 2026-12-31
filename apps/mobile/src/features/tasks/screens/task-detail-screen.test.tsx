/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import { usePresence } from '@/data/presence';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { taskKey, useLocalChanges } from '@/features/history/stores/local-changes';
import { useAuthStore } from '@/stores/auth';

import { NewTaskScreen } from './new-task-screen';
import { TaskDetailScreen } from './task-detail-screen';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';
import { useDefaultProjectStore } from '../stores/default-project';

const mockPush = jest.fn();
let mockRoles: Record<string, string> = {};
const mockStartMove = jest.fn();
let mockCanMove = false;
const mockBack = jest.fn();
// Menu follow-ups normally wait for the sheet's close animation; run them at once in tests.
jest.mock('../data/share', () => ({ useWhatsAppInstalled: () => true, logShare: jest.fn() }));
jest.mock('../data/nudge', () => ({ useNudgeState: () => null, sendNudge: jest.fn() }));
jest.mock('@/data/share-templates', () => ({
  useShareTemplates: () => ({ data: [], loading: false }),
  useShareTemplateUses: () => ({ data: [], loading: false }),
  setShareTemplateUse: jest.fn(),
}));
let mockFontScale = 1;
// The module react-native's useWindowDimensions comes from (see list-row.test.tsx).
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 412, height: 915, scale: 2.625, fontScale: mockFontScale }),
}));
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
// A stand-in that shows where the screen places the banner (KD-28: at the top, with the others).
jest.mock('@/features/members/components/invite-banner', () => ({
  InviteBanner: ({ assigneeIds }: { assigneeIds: readonly string[] }) => {
    const { View } = require('react-native');
    return assigneeIds.length > 0 ? <View testID="task.invite-banner" /> : null;
  },
}));
// T10: `present` answers with `mockPickerResult` when a test sets one (else nothing happens).
let mockPickerResult: unknown = null;
jest.mock('@/features/members/components/people-picker', () => {
  const { useImperativeHandle } = require('react');
  return {
    PeoplePicker: ({ ref, onDone }: { ref: unknown; onDone(result: unknown): void }) => {
      useImperativeHandle(ref, () => ({
        present: () => {
          if (mockPickerResult) onDone(mockPickerResult);
        },
      }));
      return null;
    },
  };
});
jest.mock('@/features/members/data/invites', () => ({
  resolvePeople: jest.fn(async (p: unknown[]) => p),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => {
    const names: Record<string, string> = { me: 'Karan', amit: 'Amit', raj: 'Rajesh' };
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
jest.mock('@/features/contacts/hooks/use-people', () => ({ usePeopleRows: () => [] }));
// M3 board parts (mobile-m3-board) have their own tests (features/board).
const mockTaskM3 = jest.fn();
jest.mock('@/features/board/linked/task-m3', () => ({
  useTaskM3: (input: unknown) => ({
    ...mockTaskM3(input),
    options: [],
    onSelect: () => false,
    banner: null,
    moving: false,
    canMove: mockCanMove,
    startMove: mockStartMove,
    deleteNote: null,
    elements: null,
  }),
}));
jest.mock('@/features/board/linked/linked-task-detail', () => ({ LinkedTaskDetail: () => null }));
jest.mock('@/features/board/linked/moved-task', () => ({
  isMovedTombstone: (t: { movedTo?: unknown } | null) => !!t?.movedTo,
  MovedTask: () => null,
}));
// M2b attachments: Storage and pickers are native; the grid is tested on its own.
// M3 (mobile-m3-task): presence (RTDB) and time entries are native; their parts are tested alone.
jest.mock('@/features/notifications/data/prefs', () => ({
  usePrefs: () => ({ prefs: { seen: {} }, loading: false }),
}));
jest.mock('@/features/fields/data/fields', () => ({ setFieldValue: jest.fn() }));
jest.mock('@/features/rules/data/rules', () => ({
  useRules: () => ({ data: [], loading: false, error: null }),
}));
jest.mock('@/data/presence', () => ({ usePresence: jest.fn(() => []) }));
jest.mock('@/data/time-logs', () => ({
  useTimeLogs: jest.fn(() => ({ data: [], loading: false, error: null })),
  logTime: jest.fn(() => 'log1'),
  editTimeLogEntry: jest.fn(),
  deleteTimeLogEntry: jest.fn(),
  timeLogIdOfLabel: (label: string) => (label.startsWith('Log time:') ? label.slice(9) : null),
}));
jest.mock('@/data/attachments', () => ({
  useAttachments: jest.fn(() => ({ data: [], loading: false, error: null })),
  addAttachment: jest.fn(() => 'a1'),
  newAttachmentId: jest.fn(() => 'a1'),
  deleteAttachment: jest.fn(),
  setTaskCover: jest.fn(),
  cancelUpload: jest.fn(),
  retryUpload: jest.fn(),
  startAttachmentOutbox: jest.fn(),
}));
jest.mock('../components/attachments/attachment-viewer', () => ({ AttachmentViewer: () => null }));
jest.mock('../data/attachment-files', () => ({
  pickAttachments: jest.fn(async () => ({ files: [], rejected: [] })),
  openFile: jest.fn(),
  shareFile: jest.fn(),
  saveImage: jest.fn(),
}));
jest.mock('@/data', () => ({
  useTask: jest.fn(),
  useProjectAccess: jest.fn(),
  isPermissionDenied: (code: string | null) => !!code && code.includes('permission-denied'),
  useComments: jest.fn(() => ({ data: [], loading: false, error: null })),
  useRelations: jest.fn(() => ({ data: [], loading: false, error: null })),
  useSubtasksSharedWithMe: jest.fn(() => ({ data: [], loading: false, error: null })),
  useOtherTask: jest.fn(() => ({ data: null, loading: false, missing: true, error: null })),
  useProjectCard: jest.fn(() => ({ data: null, loading: false, missing: true, error: null })),
  projectCardAsProject: jest.fn(),
  useVisibleCorpus: jest.fn(() => ({
    projects: [],
    tasks: [],
    taskOnlyProjectIds: new Set(),
    loading: false,
  })),
  millis: (t: { toMillis?: () => number } | null) => t?.toMillis?.() ?? null,
  addMembers: jest.fn(),
  addRelation: jest.fn(() => 'rel1'),
  removeRelation: jest.fn(),
  addComment: jest.fn(() => 'c9'),
  editComment: jest.fn(),
  deleteComment: jest.fn(),
  toggleReaction: jest.fn(),
  COMMENT_WRITE_LABEL: 'Send comment',
  setAssignees: jest.fn(),
  unassignMe: jest.fn(),
  setCompletionMode: jest.fn(),
  markPartDone: jest.fn(),
  markPartNotDone: jest.fn(),
  useSubtasks: jest.fn(() => ({ data: [], loading: false, error: null })),
  useTaskHistory: jest.fn(() => ({ data: [], loading: false, error: null })),
  usePinLookup: jest.fn(() => ({ projects: new Set(), tasks: new Set(), pins: [] })),
  useTaskWriteErrors: jest.fn(() => []),
  useWriteErrors: {
    getState: () => ({ dismiss: jest.fn(), errors: [] }),
    subscribe: () => () => undefined,
  },
  createTag: jest.fn(() => 'newTag'),
  updateTask: jest.fn(),
  setTaskRepeat: jest.fn(),
  setStatus: jest.fn(),
  toggleComplete: jest.fn(),
  createSubtask: jest.fn(() => 'sub1'),
  addChecklistItem: jest.fn(() => 'i9'),
  toggleChecklistItem: jest.fn(),
  editChecklistItem: jest.fn(),
  removeChecklistItem: jest.fn(),
  clearChecklist: jest.fn(),
  archiveTask: jest.fn(),
  unarchiveTask: jest.fn(),
  softDeleteTask: jest.fn(),
  restoreTask: jest.fn(),
  pinTask: jest.fn(),
  unpinTask: jest.fn(),
  // New task (D7/D8)
  createTask: jest.fn(() => 'new1'),
  orderAtEnd: jest.fn(() => 'a9'),
  roleOf: (pid: string, p: { ownerId: string }) => (p.ownerId === pid ? 'owner' : null),
  fetchTask: jest.fn(async () => null),
  useProjects: jest.fn(() => ({ data: [], loading: false, error: null })),
  useAllProjects: jest.fn(() => ({ data: [], loading: false, error: null })),
  unarchiveProject: jest.fn(),
  useBoardTasks: jest.fn(() => ({ data: [], loading: false, error: null })),
  useMembers: jest.fn(() => ({
    data: [
      { personId: 'me', role: 'owner', state: 'active' },
      { personId: 'raj', role: 'member', state: 'active' },
      { personId: 'amit', role: 'viewer', state: 'active' },
    ],
    loading: false,
    error: null,
  })),
  setTaskApprover: jest.fn(),
  sendBackTask: jest.fn(),
  setNeedsPhoto: jest.fn(),
  useProjectRole: jest.fn((p: { id: string } | null) => {
    const role = p ? (mockRoles[p.id] ?? 'owner') : null;
    return {
      role,
      permissions: { editTasks: role === 'owner' || role === 'member' },
      loading: false,
    };
  }),
}));

const m = data as jest.Mocked<typeof data>;

function Screen() {
  return <TaskDetailScreen projectId="home" taskId="t1" />;
}

function setup(
  task: Partial<TaskDoc> | null,
  opts: {
    project?: ProjectDoc;
    missing?: boolean;
    subtasks?: TaskDoc[];
    role?: 'owner' | 'member' | 'viewer' | null;
  } = {},
) {
  const t = task ? makeTask(task) : null;
  m.useTask.mockImplementation((_p, id) =>
    id === (t?.id ?? 't1')
      ? { data: t, loading: !t && !opts.missing, missing: !!opts.missing, error: null }
      : { data: null, loading: false, missing: false, error: null },
  );
  m.useProjectAccess.mockReturnValue({
    project: opts.project ?? makeProject(),
    role: opts.role === undefined ? 'owner' : opts.role,
    loading: false,
  });
  m.useSubtasks.mockReturnValue({ data: opts.subtasks ?? [], loading: false, error: null });
  return t;
}

/** The given testIDs in the order they render on screen (first of each). */
function screenOrder(ids: string[]): string[] {
  const seen: string[] = [];
  const any = new RegExp(
    `^(${ids.map((i) => i.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`,
  );
  for (const el of screen.getAllByTestId(any)) {
    const testID = el.props.testID as string;
    if (!seen.includes(testID)) seen.push(testID);
  }
  return seen;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanMove = false;
  mockPickerResult = null;
  useAuthStore.setState({ pid: 'me', profile: { displayName: 'Karan', avatarUrl: null } });
  useLocalChanges.getState().reset();
});

describe('TaskDetailScreen (T3)', () => {
  it('shows the always-visible rows, short ID and status', async () => {
    setup({ priority: 'high', tagIds: ['t1'] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.shortId)).toHaveTextContent('HOME-12');
    // 48 dp target even for short ids such as "ME-4" (device a11y check).
    expect(screen.getByTestId(TestIds.task.shortId).props.className).toMatch(/\bmin-w-12\b/);
    expect(screen.getByText('Buy router')).toBeOnTheScreen();
    expect(screen.getByLabelText('Status: To do')).toBeOnTheScreen();
    expect(screen.getByLabelText('Due date: Add')).toBeOnTheScreen();
    expect(screen.getByLabelText('Priority: High')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tags: Errands')).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.task.startRow)).toBeNull();
    // F-4d viii: no footer under Comments / History.
    expect(screen.queryByTestId(TestIds.task.footer)).toBeNull();
    expect(screen.queryByText(/Created by/)).toBeNull();
  });

  it('shows Status first, then Project (F-4d iii, xiii); the Personal project is named (KD-2)', async () => {
    setup({ tagIds: ['t1'] }, { project: makeProject({ personal: true, name: 'Personal' }) });
    await render(<Screen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel as string | undefined)
      .filter((l): l is string => !!l && /^(Status|Project|Due date|Priority|Tags):/.test(l));
    expect(labels.map((l) => l.split(':')[0])).toEqual([
      'Status',
      'Project',
      'Due date',
      'Priority',
      'Tags',
    ]);
    expect(screen.getByTestId(TestIds.task.projectRow)).toHaveTextContent(/Personal$/);
    expect(screen.getByLabelText('Project: Personal')).toBeOnTheScreen();
    // Moving is not offered here (mock): the row is read-only.
    expect(screen.getByTestId(TestIds.task.projectRow)).toBeDisabled();
  });

  it('tapping the Project row starts the existing Move to project flow', async () => {
    mockCanMove = true;
    setup({});
    await render(<Screen />);
    expect(screen.getByLabelText('Project: Home setup')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    expect(mockStartMove).toHaveBeenCalled();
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
      [],
      false,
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

  it('keeps Tags in Add details until the task has tags (KD-4)', async () => {
    setup({});
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.task.tagsRow)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    // First in the menu, then Approver (KD-94), Needs a photo (KD-91), Subtask and Checklist.
    const items = screen.getAllByRole('menuitem').map((i) => i.props.accessibilityLabel);
    expect(items.slice(0, 5)).toEqual([
      'Tags',
      'Approver',
      'Needs a photo',
      'Subtask',
      'Checklist',
    ]);
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetailsTags));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.row('t2')));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    expect(m.updateTask).toHaveBeenCalledWith(
      'home',
      't1',
      expect.objectContaining({ tagIds: ['t2'] }),
    );
  });

  it('shows the Tags row without opening Add details once the task has tags (KD-4)', async () => {
    setup({ tagIds: ['t1'] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.tagsRow)).toHaveTextContent(/Errands/);
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.queryByTestId(TestIds.task.addDetailsTags)).toBeNull();
  });

  it('puts Add details under the property rows, its sections under it and the notes last (KD-28)', async () => {
    setup(
      {
        tagIds: ['t1'],
        startAt: ts(new Date(2027, 0, 4, 12).getTime()),
        checklist: [{ id: 'i1', text: 'Milk', done: false }],
      },
      { subtasks: [makeTask({ id: 's1', title: 'Pick a model', parentId: 't1' })] },
    );
    await render(<Screen />);
    const order = [
      TestIds.task.priorityRow,
      TestIds.task.tagsRow,
      TestIds.task.startRow,
      TestIds.task.addDetails,
      TestIds.task.subtasksHeader,
      TestIds.task.checklistHeader,
      TestIds.task.description,
      TestIds.taskCollab.activityHistory,
    ];
    expect(screenOrder(order)).toEqual(order);
  });

  it('shows the invite banner at the top with the other banners, not under Add details (KD-28)', async () => {
    setup({ archived: true, assigneeIds: ['raj'] });
    await render(<Screen />);
    const order = [
      TestIds.task.archivedBanner,
      TestIds.inviteBanner.banner,
      TestIds.task.circle,
      TestIds.task.statusPill,
      TestIds.task.description,
    ];
    expect(screenOrder(order)).toEqual(order);
  });

  it('a Viewer sees tags that are set, and no Tags to add', async () => {
    setup({}, { role: 'viewer' });
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.task.tagsRow)).toBeNull();
    expect(screen.queryByTestId(TestIds.task.addDetailsTags)).toBeNull();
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

  it('drops an empty new checklist when its field loses focus (F-4d xii)', async () => {
    setup({});
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    await fireEvent.press(screen.getByText('Checklist'));
    expect(screen.getByTestId(TestIds.task.checklistHeader)).toBeOnTheScreen();
    await fireEvent(screen.getByTestId(TestIds.task.addItemInput), 'blur');
    expect(screen.queryByTestId(TestIds.task.checklistHeader)).toBeNull();
    expect(m.addChecklistItem).not.toHaveBeenCalled();
  });

  it('says "The item" when the checklist has one item', async () => {
    setup({ checklist: [{ id: 'i1', text: 'Milk', done: false }] });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistOptions));
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistDeleteAll));
    expect(screen.getByText('The item will be removed from this task.')).toBeOnTheScreen();
  });

  it('deletes the whole checklist after a confirm and records History (F-4d iv)', async () => {
    // Offline (served from cache): the local History entries wait for sync.
    const task = setup({
      fromCache: true,
      checklist: [
        { id: 'i1', text: 'Milk', done: false },
        { id: 'i2', text: 'Eggs', done: true },
      ],
    });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistOptions));
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistDeleteAll));
    expect(screen.getByText('All 2 items will be removed from this task.')).toBeOnTheScreen();
    expect(m.clearChecklist).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistDeleteConfirm));
    expect(m.clearChecklist).toHaveBeenCalledWith(task);
    expect(
      useLocalChanges.getState().byTask[taskKey('home', 't1')]?.map((c) => [c.type, c.old]),
    ).toEqual(
      expect.arrayContaining([
        ['checklist_item_removed', 'Milk'],
        ['checklist_item_removed', 'Eggs'],
      ]),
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

  it('deletes one checklist item only after a confirm (D15)', async () => {
    setup({ checklist: [{ id: 'i1', text: 'Milk', done: false }] });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistDelete('i1')));
    expect(m.removeChecklistItem).not.toHaveBeenCalled();
    expect(screen.getByText('Delete "Milk"?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.checklistItemDeleteConfirm));
    expect(m.removeChecklistItem).toHaveBeenCalled();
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

  describe('a new subtask starts with the Default assignee (KD-41, owner 2026-12-24)', () => {
    async function addSubtask(defaultAssignee: string | null, memberIds = ['me', 'amit']) {
      const sub = makeTask({
        id: 's1',
        title: 'Pick a model',
        parentId: 't1',
        ancestorIds: ['t1'],
      });
      setup({}, { subtasks: [sub], project: makeProject({ memberIds, defaultAssignee }) });
      await render(<Screen />);
      await fireEvent.press(screen.getByTestId(TestIds.task.addSubtask));
      await fireEvent.changeText(screen.getByTestId(TestIds.task.addSubtaskInput), 'Check ports');
      await fireEvent(screen.getByTestId(TestIds.task.addSubtaskInput), 'submitEditing');
      expect(m.createSubtask).toHaveBeenCalledTimes(1);
      expect(m.createSubtask.mock.calls[0]?.[2]).toBe('Check ports');
    }

    it('a person: assigned right after the subtask is written', async () => {
      await addSubtask('amit');
      expect(m.setAssignees).toHaveBeenCalledTimes(1);
      expect(m.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub1', projectId: 'home', assigneeIds: [] }),
        ['amit'],
        {},
      );
    });

    it('"Whoever creates the task" assigns whoever adds the subtask', async () => {
      await addSubtask('creator');
      expect(m.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub1', creatorId: 'me' }),
        ['me'],
        {},
      );
    });

    it('none: the subtask starts with no one, as before', async () => {
      await addSubtask(null);
      expect(m.setAssignees).not.toHaveBeenCalled();
    });

    it('a person who has left the project is skipped', async () => {
      await addSubtask('raj');
      expect(m.setAssignees).not.toHaveBeenCalled();
    });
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

  it('archives from the menu after a confirm (D15) and goes back; archived tasks are read-only with Unarchive', async () => {
    setup({});
    const { unmount } = await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuArchive));
    expect(m.archiveTask).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.taskMenu.archiveConfirm));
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

  it('does not say "No history yet" before the server has answered (KD-66)', async () => {
    setup({});
    m.useTaskHistory.mockReturnValue({ data: [], loading: false, error: null, unconfirmed: true });
    const view = await render(<Screen />);
    expect(screen.queryByTestId(TestIds.history.empty)).toBeNull();
    expect(screen.getByTestId(TestIds.history.skeleton)).toBeOnTheScreen();
    m.useTaskHistory.mockReturnValue({ data: [], loading: false, error: null });
    await view.rerender(<Screen />);
    expect(screen.getByTestId(TestIds.history.empty)).toBeOnTheScreen();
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

describe('TaskDetailScreen M2a (12.4)', () => {
  const comment = (patch: Record<string, unknown>) => ({
    id: 'c1',
    authorId: 'amit',
    body: 'Can you check @{me}?',
    parentCommentId: null,
    mentionIds: ['me'],
    reactions: { amit: ['thumbs_up'] },
    createdAt: ts(Date.now() - 60_000),
    createdAtMs: Date.now() - 60_000,
    editedAt: null,
    deletedAt: null,
    edited: false,
    deleted: false,
    updatedAt: ts(0),
    lastModifiedBy: 'amit',
    pending: false,
    fromCache: false,
    ...patch,
  });

  afterEach(() => {
    m.useComments.mockReturnValue({ data: [], loading: false, error: null });
  });

  it('shows the Assignees row, the Everyone completes line and my Mark done', async () => {
    setup({
      assigneeIds: ['me', 'amit'],
      completion: { mode: 'all', doneBy: { amit: ts(1) } },
    });
    await render(<Screen />);
    expect(screen.getByLabelText('Assignees: You and Amit')).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.taskCollab.completionMode)).toHaveTextContent(
      'Everyone completes · 1 of 2 done',
    );
    expect(screen.getByTestId(TestIds.taskCollab.progressRing)).toBeOnTheScreen();
    expect(screen.getByLabelText('Amit, Done')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.partMarkDone));
    expect(m.markPartDone).toHaveBeenCalled();
  });

  it('asks "Complete for everyone?" before a non-assignee completes', async () => {
    setup({ assigneeIds: ['amit', 'raj'], completion: { mode: 'all', doneBy: {} } });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.circle));
    expect(screen.getByText('Complete for everyone?')).toBeOnTheScreen();
    expect(screen.getByText("2 people haven't marked their part done.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.completeEveryoneConfirm));
    expect(m.setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'home' }),
      expect.objectContaining({ id: 't1' }),
      'done',
      [],
      false,
    );
  });

  it('shows the Blocked badge and the T13 alert; Cancel writes nothing', async () => {
    setup({ openBlockerCount: 1, openBlockerIds: ['x9'] });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.taskCollab.blockedBadge)).toBeOnTheScreen();
    expect(screen.getByLabelText('Blocked by 1 open task')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.circle));
    expect(screen.getByText('Complete while blocked?')).toBeOnTheScreen();
    expect(screen.getByText("Buy router is blocked by a task you can't see.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.completeBlocked.cancel));
    expect(m.toggleComplete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.task.circle));
    await fireEvent.press(screen.getByTestId(TestIds.completeBlocked.confirm));
    expect(m.toggleComplete).toHaveBeenCalled();
  });

  it.each([
    ['project', {}, { archived: true }],
    ['task', { archived: true }, {}],
  ])('task-only view: no link to the project from an archived %s', async (_what, task, project) => {
    setup(
      { assigneeIds: ['me'], responsibleIds: ['me'], creatorId: 'amit', ...task },
      { role: null, project: makeProject({ ownerId: 'amit', memberIds: ['amit'], ...project }) },
    );
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.task.breadcrumbProject)).toBeNull();
  });

  it('task-only view: edits the task and all subtasks (KD-77), Unassign me', async () => {
    setup(
      {
        assigneeIds: ['me'],
        responsibleIds: ['me'],
        creatorId: 'amit',
        subtaskCount: 3,
        subtaskDoneCount: 1,
        checklist: [{ id: 'i1', text: 'Milk', done: false }],
      },
      { role: null, project: makeProject({ ownerId: 'amit', memberIds: ['amit'] }) },
    );
    m.useSubtasksSharedWithMe.mockReturnValue({
      data: [
        makeTask({ id: 's1', title: 'Theirs', parentId: 't1', inheritedIds: ['me'] }),
        makeTask({
          id: 's2',
          title: 'Mine too',
          parentId: 't1',
          statusCategory: 'done',
          assigneeIds: ['me'],
          inheritedIds: ['me'],
        }),
      ],
      loading: false,
      error: null,
    });
    await render(<Screen />);
    // KD-80: no line saying why the task is visible.
    expect(screen.queryByText(/You can see this task/)).toBeNull();
    // KD-79: the project opens with the tasks I can see.
    expect(screen.getByTestId(TestIds.task.breadcrumbProject)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.dueRow)).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.priorityRow)).toBeEnabled();
    expect(screen.getByTestId(TestIds.taskCollab.assigneesRow)).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.subtasksHeader)).toHaveTextContent('Subtasks · 1 of 2');
    // KD-77: every subtask is there, and mine to complete.
    expect(m.useSubtasksSharedWithMe).toHaveBeenLastCalledWith('home', 't1', true);
    expect(screen.queryByText(/you can't see/)).toBeNull();
    expect(screen.getByTestId(TestIds.task.subtaskRow('s1'))).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.subtaskCircle('s1'))).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.subtaskCircle('s2'))).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.addSubtask)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.checklistCheckbox('i1'))).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.checklistDelete('i1'))).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.checklistOptions)).toBeOnTheScreen();
    // Not for them: Repeat, relations, attachments of the task, and moving it.
    expect(screen.queryByTestId(TestIds.repeat.taskRow)).toBeNull();
    expect(mockTaskM3).toHaveBeenLastCalledWith(expect.objectContaining({ canEdit: false }));
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.queryByText('Relation')).toBeNull();
    expect(screen.queryByText('Attachment')).toBeNull();
    expect(screen.getByText('Start date')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    expect(screen.getByTestId(TestIds.task.menuArchive)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.menuDelete)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.menuUnassignMe));
    expect(screen.getByText("You'll stop seeing this task.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.unassignConfirm));
    expect(m.unassignMe).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it('KD-77: an assignee deletes the task they were given', async () => {
    setup({ assigneeIds: ['me'], responsibleIds: ['me'], creatorId: 'amit' }, { role: null });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.more));
    await fireEvent.press(screen.getByTestId(TestIds.task.menuDelete));
    await fireEvent.press(screen.getByTestId(TestIds.task.deleteConfirm));
    expect(m.softDeleteTask).toHaveBeenCalledWith('home', 't1');
    expect(mockBack).toHaveBeenCalled();
  });

  it('KD-77: an assignee sees the completion mode but does not change it', async () => {
    setup({ assigneeIds: ['me', 'amit'] }, { role: 'viewer' });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.taskCollab.completionMode)).toBeDisabled();
    expect(screen.getByTestId(TestIds.taskCollab.assigneesRow)).toBeEnabled();
  });

  it('KD-77: handing my task to somebody else leaves it, as Unassign me does', async () => {
    setup({ assigneeIds: ['me'], responsibleIds: ['me'], creatorId: 'amit' }, { role: null });
    const person = (personId: string) => ({ key: personId, personId, state: 'active', name: 'x' });
    mockPickerResult = {
      mode: 'assign',
      selected: [person('raj')],
      added: [person('raj')],
      removed: [person('me')],
      alsoAddToProject: false,
    };
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.assigneesRow));
    mockPickerResult = null;
    expect(m.setAssignees).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      ['raj'],
      expect.anything(),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  describe('a subtask I see through the task above it (KD-77)', () => {
    const open = async (patch: Partial<TaskDoc> = {}) => {
      const outside = makeProject({ ownerId: 'amit', memberIds: ['amit', 'raj'] });
      setup(
        {
          parentId: 'p1',
          ancestorIds: ['p1'],
          creatorId: 'amit',
          responsibleIds: ['amit'],
          inheritedIds: ['me'],
          ...patch,
        },
        { role: null, project: outside },
      );
      const show = m.useTask.getMockImplementation();
      m.useTask.mockImplementation((p, id) =>
        id === 'p1'
          ? {
              data: makeTask({ id: 'p1', title: 'Plan trip', assigneeIds: ['me'] }),
              loading: false,
              missing: false,
              error: null,
            }
          : (show as NonNullable<typeof show>)(p, id),
      );
      await render(<Screen />);
    };

    it('is mine to edit, links to the task above, and shares nothing about me', async () => {
      await open({ checklist: [{ id: 'i1', text: 'Milk', done: false }] });
      await fireEvent.press(screen.getByTestId(TestIds.task.parentLink));
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({ params: { projectId: 'home', taskId: 'p1' } }),
      );
      expect(screen.queryByTestId(TestIds.composer.viewerNote)).toBeNull();
      expect(screen.getByTestId(TestIds.task.checklistCheckbox('i1'))).toBeEnabled();
      expect(screen.getByTestId(TestIds.task.dueRow)).toBeEnabled();
      expect(screen.getByTestId(TestIds.task.addDetails)).toBeOnTheScreen();
      expect(jest.mocked(usePresence)).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      );
      expect(mockTaskM3).toHaveBeenLastCalledWith(
        expect.objectContaining({ canEdit: false, taskOnly: true, canShowElsewhere: false }),
      );
      await fireEvent.press(screen.getByTestId(TestIds.task.more));
      expect(screen.queryByTestId(TestIds.taskCollab.menuUnassignMe)).toBeNull();
    });

    it('that is mine too: unassigning leaves it open, and says so', async () => {
      await open({ assigneeIds: ['me'], responsibleIds: ['me'] });
      await fireEvent.press(screen.getByTestId(TestIds.task.more));
      await fireEvent.press(screen.getByTestId(TestIds.taskCollab.menuUnassignMe));
      expect(screen.getByText(/You'll still see this task/)).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId(TestIds.taskCollab.unassignConfirm));
      expect(m.unassignMe).toHaveBeenCalled();
      expect(mockBack).not.toHaveBeenCalled();
    });
  });

  it('an unassigned Viewer reads comments with no composer, no Reply', async () => {
    setup(
      {},
      { role: 'viewer', project: makeProject({ ownerId: 'amit', memberIds: ['amit', 'me'] }) },
    );
    m.useComments.mockReturnValue({ data: [comment({})] as never, loading: false, error: null });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.composer.viewerNote)).toHaveTextContent(
      'You can view this task.',
    );
    expect(screen.getByTestId(TestIds.comments.row('c1'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.comments.reply('c1'))).toBeNull();
    expect(screen.getByLabelText('Thumbs up, 1 person')).toBeOnTheScreen();
  });

  it('lists comments with names for mentions and sends a new one', async () => {
    setup({ assigneeIds: ['amit'] });
    m.useComments.mockReturnValue({ data: [comment({})] as never, loading: false, error: null });
    await render(<Screen />);
    expect(screen.getByText('@Karan')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId(TestIds.composer.field), 'On it');
    await fireEvent.press(screen.getByTestId(TestIds.composer.send));
    expect(m.addComment).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      'On it',
      null,
      [],
    );
  });

  it('pins the composer under the task while Comments is selected, after the thread (KD-38)', async () => {
    setup({ assigneeIds: ['amit'] });
    m.useComments.mockReturnValue({ data: [comment({})] as never, loading: false, error: null });
    await render(<Screen />);
    const dock = screen.getByTestId(TestIds.composer.dock);
    // The composer lives in the pinned bar, not in the scrolling content, and screen readers
    // reach it after the comments.
    expect(within(dock).getByTestId(TestIds.composer.field)).toBeOnTheScreen();
    expect(within(dock).queryByTestId(TestIds.comments.row('c1'))).toBeNull();
    const order = [TestIds.comments.row('c1'), TestIds.composer.dock];
    expect(screenOrder(order)).toEqual(order);

    // A reply from the thread still answers that comment.
    await fireEvent.press(screen.getByTestId(TestIds.comments.reply('c1')));
    expect(within(dock).getByTestId(TestIds.composer.contextBar)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId(TestIds.composer.field), 'Agreed');
    await fireEvent.press(screen.getByTestId(TestIds.composer.send));
    expect(m.addComment).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      'Agreed',
      expect.objectContaining({ id: 'c1' }),
      [],
    );

    // History: no composer.
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.activityHistory));
    expect(screen.queryByTestId(TestIds.composer.dock)).toBeNull();
    expect(screen.queryByTestId(TestIds.composer.field)).toBeNull();
  });

  it('switches between Comments and History', async () => {
    setup({});
    await render(<Screen />);
    // Solo task: History first.
    expect(screen.getByTestId(TestIds.history.section)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.taskCollab.activityComments));
    expect(screen.getByTestId(TestIds.comments.empty)).toHaveTextContent('No comments yet.');
  });

  it('shows access lost when the task listener is refused', async () => {
    const t = makeTask({});
    m.useTask.mockReturnValue({
      data: t,
      loading: false,
      missing: false,
      error: 'firestore/permission-denied',
    });
    m.useProjectAccess.mockReturnValue({ project: makeProject(), role: null, loading: false });
    await render(<Screen />);
    expect(screen.getByText("This task isn't available")).toBeOnTheScreen();
  });
});

describe('TaskDetailScreen M3 (mobile-m3-task)', () => {
  const rec = {
    freq: 'weekly' as const,
    interval: 1,
    byWeekday: ['fri' as const],
    monthMode: 'day' as const,
    ends: { type: 'never' as const, on: null, count: null },
    basis: 'due' as const,
    tz: 'Asia/Kolkata',
    anchor: { day: 4, month: 12, week: 1, weekday: 'fri' as const, time: null, on: '2026-12-04' },
    seriesId: 't1',
    index: 0,
    nextTaskId: null,
    lastOne: false,
    previousTaskId: null,
    previousShortId: null,
  };

  const friday = { dueAt: ts(new Date(2026, 11, 4, 12).getTime()), dueDate: '2026-12-04' };

  it('shows Time spent once logged', async () => {
    setup({ timeLoggedMinutes: 90 });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.timeSpent.row)).toHaveTextContent(/1h 30m/);
    expect(screen.getByLabelText('Time spent: 1 hour 30 minutes')).toBeOnTheScreen();
  });

  it('shows Repeat in a row of its own; it opens the choices (KD-86)', async () => {
    setup({ recurrence: rec });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.repeat.taskRow)).toHaveTextContent(
      /^Repeat\s*Every week on Friday$/,
    );
    expect(screen.getByLabelText('Repeat, Every week on Friday')).toBeEnabled();
    // A repeating task has no due date.
    expect(screen.queryByTestId(TestIds.task.dueRow)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.taskRow));
    expect(screen.getByTestId(TestIds.repeat.option('weekly'))).toBeChecked();
    expect(screen.queryByTestId(TestIds.datePicker.sheet)).toBeNull();
  });

  it('a repeat and the due date going are one write (KD-86)', async () => {
    setup({ ...friday, fromCache: true });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.repeat.taskRow));
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('weekly')));
    expect(m.setTaskRepeat).toHaveBeenCalledTimes(1);
    expect(m.setTaskRepeat).toHaveBeenCalledWith(
      'home',
      't1',
      expect.objectContaining({
        byWeekday: ['fri'],
        anchor: expect.objectContaining({ on: '2026-12-04' }),
      }),
    );
    expect(m.updateTask).not.toHaveBeenCalled();
    // Until it syncs, History has the due date that went.
    expect(useLocalChanges.getState().byTask[taskKey('home', 't1')]).toEqual([
      expect.objectContaining({ type: 'field_changed', field: 'dueAt', new: null }),
    ]);
  });

  it('a date from before KD-86 stays readable, and is not changed', async () => {
    setup({ recurrence: rec, ...friday });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.dueRow)).toBeDisabled();
    expect(screen.getByTestId(TestIds.repeat.taskRow)).toBeEnabled();
  });

  it('a task whose next one is there can repeat again, and has its due date back', async () => {
    setup({ recurrence: { ...rec, nextTaskId: 't1_r1' } });
    await render(<Screen />);
    expect(screen.getByLabelText('Repeat, Never')).toBeEnabled();
    expect(screen.getByTestId(TestIds.task.dueRow)).toBeEnabled();
  });

  it('a done task says when the next one appears; its repeat can be stopped', async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const tomorrow = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setup({
      statusCategory: 'done',
      recurrence: { ...rec, tz },
      nextRepeatAt: ts(tomorrow.getTime()),
    } as never);
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.repeat.nextWaiting)).toHaveTextContent(
      'Next one appears tomorrow',
    );
    expect(screen.queryByTestId(TestIds.task.dueRow)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.taskRow));
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('never')));
    expect(m.setTaskRepeat).toHaveBeenCalledWith('home', 't1', null);
  });

  it('finished offline: the next one is planned later', async () => {
    setup({ statusCategory: 'done', recurrence: rec, pending: true });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.repeat.nextWaiting)).toHaveTextContent(
      "Next one is planned when you're online.",
    );
  });

  it('a task that does not repeat says "Never"; Add details has no Repeat', async () => {
    setup({});
    await render(<Screen />);
    expect(screen.getByLabelText('Repeat, Never')).toBeEnabled();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.getByTestId(TestIds.timeSpent.addDetails)).toBeOnTheScreen();
    expect(screen.queryByTestId('task.add-details-repeat')).toBeNull();
  });

  it('people who cannot edit see Repeat only when the task repeats', async () => {
    setup({ assigneeIds: ['me'] }, { role: 'viewer' });
    const view = await render(<Screen />);
    expect(screen.queryByTestId(TestIds.repeat.taskRow)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.getByTestId(TestIds.timeSpent.addDetails)).toBeOnTheScreen();
    await view.unmount();

    setup({ assigneeIds: ['me'], recurrence: rec }, { role: 'viewer' });
    await render(<Screen />);
    expect(screen.getByLabelText('Repeat, Every week on Friday')).toBeDisabled();
  });

  it('a done task that was the last one has no Repeat row', async () => {
    setup({ statusCategory: 'done', recurrence: { ...rec, lastOne: true }, ...friday });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.task.dueRow)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.repeat.taskRow)).toBeNull();
  });
});

describe('New task (D7/D8, F-4d i–ii): T3 as a draft', () => {
  const personal = makeProject({ id: 'personal_me', name: 'Personal', key: 'ME', personal: true });
  const home = makeProject();
  const club = makeProject({ id: 'club', name: 'Book club', key: 'BC', ownerId: 'amit' });

  function setupDraft(project: ProjectDoc = personal) {
    m.useTask.mockReturnValue({ data: null, loading: false, missing: false, error: null });
    m.useProjectAccess.mockImplementation((id) => {
      const p = [home, personal, club].find((x) => x.id === id) ?? null;
      return {
        project: p,
        role: p ? ((mockRoles[p.id] ?? 'owner') as 'owner') : null,
        loading: false,
      };
    });
    m.useProjects.mockReturnValue({ data: [personal, home, club], loading: false, error: null });
    m.useAllProjects.mockReturnValue({ data: [], loading: false, error: null });
    return project;
  }

  const setDefault = (id: string | null, loading = false) =>
    useDefaultProjectStore.setState({ value: { id, loading } });
  beforeEach(() => {
    jest.useFakeTimers();
    mockRoles = {};
    setDefault(null);
  });
  afterEach(() => jest.useRealTimers());

  describe('Default project (KD-101)', () => {
    const typeAndLeaveTitle = async (title: string) => {
      const input = screen.getByTestId(TestIds.task.titleInput);
      await fireEvent.changeText(input, title);
      await fireEvent(input, 'blur');
    };
    const row = () => screen.getByTestId(TestIds.task.projectRow);

    it('starts there with the chosen day, also after "+"', async () => {
      setupDraft();
      setDefault('home');
      const due = new Date(2026, 11, 20, 12).getTime();
      await render(<NewTaskScreen context={{ dueMs: due }} />);
      expect(row()).toHaveTextContent(/Home setup$/);
      await typeAndLeaveTitle('Fix shelf');
      expect(m.createTask).toHaveBeenCalledWith(
        expect.objectContaining({ project: home, columnId: 'todo', dueAt: due }),
      );
      await fireEvent.press(screen.getByTestId(TestIds.newTask.addAnother));
      expect(row()).toHaveTextContent(/Home setup$/);
    });

    it('a task made inside a project stays there, also in Personal', async () => {
      setupDraft();
      setDefault('home');
      await render(<NewTaskScreen context={{ projectId: 'personal_me' }} />);
      expect(row()).toHaveTextContent(/Personal$/);
      await typeAndLeaveTitle('Mine');
      expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: personal }));
    });

    it('another project can be picked for this task', async () => {
      setupDraft();
      setDefault('home');
      await render(<NewTaskScreen context={{}} />);
      await fireEvent.press(row());
      await fireEvent.press(screen.getByTestId(TestIds.newTask.projectOption('personal_me')));
      await typeAndLeaveTitle('Mine');
      expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: personal }));
    });

    it('takes no title before the setting is known, then opens in the right project', async () => {
      setupDraft();
      setDefault(null, true);
      await render(<NewTaskScreen context={{}} />);
      expect(screen.getByTestId(TestIds.task.skeleton)).toBeOnTheScreen();
      expect(screen.queryByTestId(TestIds.task.titleInput)).toBeNull();
      await act(async () => setDefault('home'));
      expect(row()).toHaveTextContent(/Home setup$/);
    });

    it('inside a project the setting is not waited for', async () => {
      setupDraft();
      setDefault(null, true);
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      expect(row()).toHaveTextContent(/Home setup$/);
    });

    it('a setting changed meanwhile does not move the open draft', async () => {
      setupDraft();
      await render(<NewTaskScreen context={{}} />);
      await act(async () => setDefault('home'));
      expect(row()).toHaveTextContent(/Personal$/);
      await typeAndLeaveTitle('Stay');
      expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: personal }));
    });

    it('goes on in Personal when the right to add tasks is lost before the title', async () => {
      setupDraft();
      setDefault('home');
      await render(<NewTaskScreen context={{}} />);
      mockRoles = { home: 'viewer' };
      await act(async () => setDefault(null));
      expect(row()).toHaveTextContent(/Personal$/);
      await typeAndLeaveTitle('Buy milk');
      expect(m.createTask).toHaveBeenCalledTimes(1);
      expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: personal }));
    });

    it('a Member can type at once, before the role has loaded on this screen', async () => {
      setupDraft();
      setDefault('club');
      m.useProjectAccess.mockReturnValue({ project: null, role: null, loading: true });
      m.useAllProjects.mockReturnValue({ data: [club], loading: false, error: null });
      await render(<NewTaskScreen context={{}} />);
      expect(row()).toHaveTextContent(/Book club$/);
      await typeAndLeaveTitle('Read');
      expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: club }));
    });
  });

  it('opens with the title focused, "Personal" and no task id, and writes nothing', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    expect(screen.getByTestId(TestIds.task.titleInput)).toBeOnTheScreen();
    // 48 dp tall while editing, like the title it replaces (device a11y check).
    expect(screen.getByTestId(TestIds.task.titleInput).props.className).toMatch(/\bmin-h-12\b/);
    expect(screen.getByTestId(TestIds.task.projectRow)).toHaveTextContent(/Personal$/);
    expect(screen.queryByTestId(TestIds.task.shortId)).toBeNull();
    expect(screen.queryByTestId(TestIds.task.pendingChip)).toBeNull();
    expect(screen.queryByTestId(TestIds.task.breadcrumbProject)).toBeNull();
    // Add details sits under Priority, before the notes, in the draft too (KD-28).
    expect(
      screenOrder([TestIds.task.priorityRow, TestIds.task.addDetails, TestIds.task.description]),
    ).toEqual([TestIds.task.priorityRow, TestIds.task.addDetails, TestIds.task.description]);
    // Sections that need a written task wait for it: Add details offers only Tags (KD-4).
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.getAllByRole('menuitem').map((i) => i.props.accessibilityLabel)).toEqual([
      'Tags',
    ]);
    expect(screen.queryByTestId(TestIds.taskShare)).toBeNull();
    expect(m.createTask).not.toHaveBeenCalled();
  });

  it('creates the task once after a 1 s pause, with the fields set before', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityRow));
    await fireEvent.press(screen.getByTestId(TestIds.task.priorityOption('high')));
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Pay rent');
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    expect(m.createTask).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        project: personal,
        title: 'Pay rent',
        columnId: 'todo',
        order: 'a9',
        priority: 'high',
        dueAt: null,
      }),
    );
    // The task now exists: header actions appear (Share, ⋯, "+" for the next one).
    expect(screen.getByTestId(TestIds.newTask.addAnother)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.task.pendingChip)).toBeOnTheScreen();
  });

  it('tags picked from Add details before the first write go with the task (KD-4)', async () => {
    setupDraft(home);
    await render(<NewTaskScreen context={{ projectId: 'home' }} />);
    expect(screen.queryByTestId(TestIds.task.tagsRow)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetailsTags));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.row('t1')));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    expect(screen.getByTestId(TestIds.task.tagsRow)).toHaveTextContent(/Errands/);
    expect(m.createTask).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Fix shelf');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ tagIds: ['t1'] }));
  });

  it('creates on leaving the title, never twice for blur plus the pause timer', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    const input = screen.getByTestId(TestIds.task.titleInput);
    await fireEvent.changeText(input, 'Call plumber');
    await fireEvent(input, 'blur');
    expect(m.createTask).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.updateTask).not.toHaveBeenCalled();
  });

  it('later title edits rename the created task instead of creating another', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Call');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Call plumber');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.updateTask).toHaveBeenCalledWith('personal_me', 'new1', { title: 'Call plumber' });
  });

  it('leaving with an empty title discards silently', async () => {
    setupDraft();
    const view = await render(<NewTaskScreen context={{}} />);
    const input = screen.getByTestId(TestIds.task.titleInput);
    await fireEvent.changeText(input, '   ');
    await fireEvent(input, 'blur');
    expect(screen.queryByTestId(TestIds.task.titleError)).toBeNull();
    await view.unmount();
    expect(m.createTask).not.toHaveBeenCalled();
  });

  it('leaving the screen right after typing still creates the task', async () => {
    setupDraft();
    const view = await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Buy milk');
    await view.unmount();
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Buy milk' }));
  });

  it('inside a project, starts from its status and day, and can pick another project', async () => {
    setupDraft(home);
    const due = new Date(2026, 11, 20, 12).getTime();
    await render(<NewTaskScreen context={{ projectId: 'home', columnId: 'doing', dueMs: due }} />);
    expect(screen.getByTestId(TestIds.task.projectRow)).toHaveTextContent(/Home setup$/);
    expect(screen.getByTestId(TestIds.task.statusPill)).toHaveTextContent(/Doing/);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Fix shelf');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    expect(m.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ project: home, columnId: 'doing', dueAt: due }),
    );
  });

  it('a project picked before the first write is the one created in', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    await fireEvent.press(screen.getByTestId(TestIds.newTask.projectOption('home')));
    expect(screen.getByTestId(TestIds.task.projectRow)).toHaveTextContent(/Home setup$/);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Paint wall');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    expect(m.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ project: home, columnId: 'todo' }),
    );
  });

  describe('Default assignee (KD-41)', () => {
    function setupDefault(defaultAssignee: string | null, memberIds = ['me', 'amit']) {
      const project = makeProject({ memberIds, defaultAssignee });
      setupDraft();
      m.useProjectAccess.mockReturnValue({ project, role: 'owner', loading: false });
      return project;
    }
    async function writeTitle(title: string) {
      await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), title);
      await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    }

    it('the draft starts with the default person, assigned once the task is written', async () => {
      setupDefault('amit');
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      expect(screen.getByLabelText('Assignees: Amit')).toBeOnTheScreen();
      expect(m.setAssignees).not.toHaveBeenCalled();
      await writeTitle('Fix shelf');
      expect(m.createTask).toHaveBeenCalledTimes(1);
      expect(m.createTask.mock.calls[0]?.[0]).not.toHaveProperty('assigneeIds');
      expect(m.setAssignees).toHaveBeenCalledTimes(1);
      expect(m.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'new1', projectId: 'home', assigneeIds: [] }),
        ['amit'],
        {},
      );
    });

    it('"Whoever creates the task" assigns you', async () => {
      setupDefault('creator');
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      expect(screen.getByLabelText('Assignees: You')).toBeOnTheScreen();
      await writeTitle('Pay rent');
      expect(m.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'new1' }),
        ['me'],
        {},
      );
    });

    it('a pick in the draft replaces the default and is written with the task', async () => {
      setupDefault('amit', ['me', 'amit', 'raj']);
      const raj = {
        key: 'raj',
        personId: 'raj',
        phoneE164: null,
        name: 'Rajesh',
        avatarUrl: null,
        dormant: false,
        state: 'active',
      };
      mockPickerResult = {
        mode: 'assign',
        selected: [raj],
        added: [raj],
        removed: [],
        alsoAddToProject: false,
      };
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      await fireEvent.press(screen.getByTestId(TestIds.taskCollab.assigneesRow));
      expect(screen.getByLabelText('Assignees: Rajesh')).toBeOnTheScreen();
      await writeTitle('Fix shelf');
      expect(m.setAssignees).toHaveBeenCalledTimes(1);
      expect(m.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'new1', assigneeIds: [] }),
        ['raj'],
        { addToProject: [] },
      );
    });

    it('picking no one keeps the task without assignees', async () => {
      setupDefault('amit');
      mockPickerResult = {
        mode: 'assign',
        selected: [],
        added: [],
        removed: [],
        alsoAddToProject: false,
      };
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      await fireEvent.press(screen.getByTestId(TestIds.taskCollab.assigneesRow));
      expect(screen.getByLabelText('Assignees: None')).toBeOnTheScreen();
      await writeTitle('Fix shelf');
      expect(m.createTask).toHaveBeenCalledTimes(1);
      expect(m.setAssignees).not.toHaveBeenCalled();
    });

    it('none, or a person who has left: the task starts with no one, as before', async () => {
      setupDefault('raj');
      await render(<NewTaskScreen context={{ projectId: 'home' }} />);
      expect(screen.getByLabelText('Assignees: None')).toBeOnTheScreen();
      await writeTitle('Paint wall');
      expect(m.createTask).toHaveBeenCalledTimes(1);
      expect(m.setAssignees).not.toHaveBeenCalled();
    });
  });

  it('after creation the Project row is a Move', async () => {
    mockCanMove = true;
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Pay rent');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    expect(mockStartMove).toHaveBeenCalled();
  });

  it('"+" after creation opens a fresh draft in the same context', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'One');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    await fireEvent.press(screen.getByTestId(TestIds.newTask.addAnother));
    expect(screen.getByTestId(TestIds.task.titleInput)).toHaveProp('value', '');
    expect(screen.queryByTestId(TestIds.newTask.addAnother)).toBeNull();
    expect(m.createTask).toHaveBeenCalledTimes(1);
  });

  it('the Project menu lists only projects where you can add tasks (no Viewer projects)', async () => {
    mockRoles = { club: 'viewer', home: 'member' };
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    expect(screen.getByTestId(TestIds.newTask.projectOption('personal_me'))).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.newTask.projectOption('home'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.newTask.projectOption('club'))).toBeNull();
  });

  // KD-2: the Project menu of a new task.
  const onlyPersonal = () => {
    setupDraft();
    m.useProjects.mockReturnValue({ data: [personal], loading: false, error: null });
  };

  it('with only Personal, the Project menu shows it chosen and says there is no other', async () => {
    onlyPersonal();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    const option = screen.getByTestId(TestIds.newTask.projectOption('personal_me'));
    expect(option).toBeChecked();
    expect(option).toHaveTextContent(/^Personal$/);
    expect(screen.getByText(/You have no other projects to add tasks to/)).toBeOnTheScreen();
  });

  it('the Project menu says it is loading until every project has answered', async () => {
    setupDraft();
    m.useProjects.mockReturnValue({ data: [personal], loading: true, error: null });
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    expect(screen.getByText('Loading projects')).toBeOnTheScreen();
    expect(screen.queryByText(/You have no other projects/)).toBeNull();
  });

  it('keeps the Project menu open when the title pause ends, and creates in the choice', async () => {
    setupDraft();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Paint wall');
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(m.createTask).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.newTask.projectOption('home')));
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ project: home, title: 'Paint wall' }),
    );
  });

  it('keeps the Project menu open when opening it blurs the title (browsers)', async () => {
    onlyPersonal();
    await render(<NewTaskScreen context={{}} />);
    const input = screen.getByTestId(TestIds.task.titleInput);
    await fireEvent.changeText(input, 'Buy milk');
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    await fireEvent(input, 'blur');
    expect(screen.getByTestId(TestIds.newTask.projectMenu)).toBeOnTheScreen();
    expect(m.createTask).not.toHaveBeenCalled();
    // The typed title stays visible behind the menu.
    expect(
      screen.getByTestId(TestIds.task.title, { includeHiddenElements: true }),
    ).toHaveTextContent('Buy milk');
    await fireEvent.press(screen.getByLabelText('Close sheet', { includeHiddenElements: true }));
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Buy milk' }));
  });

  it('leaving with the Project menu open still creates the task', async () => {
    setupDraft();
    const view = await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Buy milk');
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    await view.unmount();
    expect(m.createTask).toHaveBeenCalledTimes(1);
  });

  it('before Personal exists, says so and opens by itself once it is there', async () => {
    m.useTask.mockReturnValue({ data: null, loading: false, missing: false, error: null });
    m.useProjectAccess.mockReturnValue({ project: null, role: null, loading: true });
    m.useProjects.mockReturnValue({ data: [], loading: true, error: null });
    const view = await render(<NewTaskScreen context={{}} />);
    expect(screen.getByTestId(TestIds.task.skeleton)).toBeOnTheScreen();
    m.useProjects.mockReturnValue({ data: [], loading: false, error: null });
    await view.rerender(<NewTaskScreen context={{}} />);
    expect(screen.getByTestId(TestIds.newTask.notReady)).toHaveTextContent(/Personal project/);
    // The project listener gave up; the projects list still brings it.
    m.useProjectAccess.mockReturnValue({ project: null, role: null, loading: false });
    m.useProjects.mockReturnValue({ data: [personal], loading: false, error: null });
    m.useAllProjects.mockReturnValue({ data: [personal], loading: false, error: null });
    await view.rerender(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'First task');
    await fireEvent(screen.getByTestId(TestIds.task.titleInput), 'blur');
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: personal }));
  });

  // KD-2 follow-up: Personal (or the given project) is archived, so nothing can be written there.
  const archivedPersonal = (role: 'owner' | 'member' = 'owner', others: ProjectDoc[] = []) => {
    setupDraft();
    m.useProjectAccess.mockReturnValue({
      project: { ...personal, archived: true },
      role,
      loading: false,
    });
    m.useProjects.mockReturnValue({ data: others, loading: false, error: null });
  };

  it('says that the project is archived, and writes the typed title once it is unarchived', async () => {
    archivedPersonal();
    const view = await render(<NewTaskScreen context={{}} />);
    expect(screen.getByTestId(TestIds.newTask.archivedNotice)).toHaveTextContent(
      /Personal is archived, so this task won't be saved there\./,
    );
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Buy milk');
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(m.createTask).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.newTask.unarchive));
    expect(m.unarchiveProject).toHaveBeenCalledWith('personal_me');
    setupDraft();
    await view.rerender(<NewTaskScreen context={{}} />);
    expect(screen.queryByTestId(TestIds.newTask.archivedNotice)).toBeNull();
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Buy milk' }));
    await view.unmount();
    expect(toast).not.toHaveBeenCalled();
  });

  it('tells screen readers about it once the title has the focus', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    archivedPersonal();
    await render(<NewTaskScreen context={{}} />);
    expect(announce).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(expect.stringContaining('Personal is archived'));
    announce.mockRestore();
  });

  it('puts Unarchive under the sentence, at any text size (Callout, KD-10.11)', async () => {
    archivedPersonal();
    const view = await render(<NewTaskScreen context={{}} />);
    // The button sits in the sentence's own column, so it goes under it and never squeezes it.
    const underSentence = () => {
      const column = screen.getByText(/^Personal is archived/).parent;
      let node = screen.getByTestId(TestIds.newTask.unarchive).parent;
      while (node && node !== column) node = node.parent;
      return node === column;
    };
    expect(underSentence()).toBe(true);
    mockFontScale = 2;
    await view.rerender(<NewTaskScreen context={{}} />);
    expect(underSentence()).toBe(true);
    mockFontScale = 1;
  });

  it('the Project menu says so too, next to what else there is to pick', async () => {
    archivedPersonal();
    await render(<NewTaskScreen context={{}} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    expect(
      screen.getByText(/^Personal is archived, so .* You have no other projects to add tasks to/),
    ).toBeOnTheScreen();
  });

  it('picking another project clears the notice and saves the task there', async () => {
    archivedPersonal('owner', [home]);
    m.useProjectAccess.mockImplementation((id) => ({
      project: id === 'home' ? home : { ...personal, archived: true },
      role: 'owner',
      loading: false,
    }));
    const view = await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Paint wall');
    await fireEvent.press(screen.getByTestId(TestIds.task.projectRow));
    await fireEvent.press(screen.getByTestId(TestIds.newTask.projectOption('home')));
    expect(screen.queryByTestId(TestIds.newTask.archivedNotice)).toBeNull();
    await view.unmount();
    expect(m.createTask).toHaveBeenCalledTimes(1);
    expect(m.createTask).toHaveBeenCalledWith(expect.objectContaining({ project: home }));
    expect(toast).not.toHaveBeenCalled();
  });

  it('only the Owner can unarchive from the notice', async () => {
    archivedPersonal('member');
    await render(<NewTaskScreen context={{ projectId: 'club' }} />);
    expect(screen.getByTestId(TestIds.newTask.archivedNotice)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.newTask.unarchive)).toBeNull();
  });

  it.each([
    ['at once', 0],
    ['after the title pause', 1500],
  ])('leaving %s with a title in an archived project says it was not saved', async (_n, wait) => {
    archivedPersonal();
    const view = await render(<NewTaskScreen context={{}} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Buy milk');
    await act(async () => {
      jest.advanceTimersByTime(wait);
    });
    expect(toast).not.toHaveBeenCalled();
    await view.unmount();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      '"Buy milk" wasn\'t saved because Personal is archived.',
      expect.anything(),
    );
    expect(m.createTask).not.toHaveBeenCalled();
  });

  it('leaving without a title says nothing', async () => {
    archivedPersonal();
    const view = await render(<NewTaskScreen context={{}} />);
    await view.unmount();
    expect(toast).not.toHaveBeenCalled();
  });

  it('opens at once with Personal archived, before its own listener answers', async () => {
    setupDraft();
    m.useProjectAccess.mockReturnValue({ project: null, role: null, loading: true });
    m.useProjects.mockReturnValue({ data: [], loading: false, error: null });
    m.useAllProjects.mockReturnValue({
      data: [{ ...personal, archived: true }],
      loading: false,
      error: null,
    });
    await render(<NewTaskScreen context={{}} />);
    expect(screen.queryByTestId(TestIds.newTask.notReady)).toBeNull();
    expect(screen.getByTestId(TestIds.newTask.archivedNotice)).toBeOnTheScreen();
  });

  it('writes nothing in a project where you are a Viewer', async () => {
    mockRoles = { club: 'viewer' };
    setupDraft(club);
    const view = await render(<NewTaskScreen context={{ projectId: 'club' }} />);
    await fireEvent.changeText(screen.getByTestId(TestIds.task.titleInput), 'Sneaky');
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    await view.unmount();
    expect(m.createTask).not.toHaveBeenCalled();
  });
});

describe('Approver (KD-94)', () => {
  const people = { memberIds: ['me', 'raj', 'amit'] };
  const finished = {
    assigneeIds: ['raj'],
    completion: { mode: 'any' as const, doneBy: { raj: ts(1) } },
  } as Partial<TaskDoc>;

  it('the approver sees who finished it and approves', async () => {
    setup(finished, { project: makeProject({ ...people, approver: 'me' }) });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.approval.callout)).toHaveTextContent(
      /Waiting for approval.*Rajesh finished this\. Is it done\?/,
    );
    await fireEvent.press(screen.getByTestId(TestIds.approval.approve));
    expect(m.toggleComplete).toHaveBeenCalledTimes(1);
  });

  it('sends it back with a reason', async () => {
    setup(finished, { project: makeProject({ ...people, approver: 'me' }) });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.approval.sendBack));
    await fireEvent.changeText(screen.getByTestId(TestIds.approval.reason), 'The sink is full.');
    await fireEvent.press(screen.getByTestId(TestIds.approval.reasonConfirm));
    expect(m.sendBackTask).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      'The sink is full.',
    );
  });

  it('everyone else sees who is asked, without buttons', async () => {
    setup(finished, { project: makeProject({ ...people, approver: 'raj' }) });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.approval.callout)).toHaveTextContent(
      /Rajesh has been asked to approve\./,
    );
    expect(screen.queryByTestId(TestIds.approval.approve)).toBeNull();
  });

  it('a task sent back says by whom and why, until it is finished again', async () => {
    const sentBack = { by: 'raj', at: ts(1), reason: 'The sink is full.' };
    setup({ sentBack }, { project: makeProject({ ...people, approver: 'raj' }) });
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.approval.sentBack)).toHaveTextContent(
      /Rajesh sent this back.*The sink is full\./,
    );
  });

  it('the row chooses among the Owner and Members; removing it asks when the task waits', async () => {
    setup({ ...finished, approver: 'raj' }, { project: makeProject(people) });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.approval.row));
    expect(screen.queryByTestId(TestIds.approval.option('amit'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.approval.option('me')));
    expect(m.setTaskApprover).toHaveBeenLastCalledWith(expect.anything(), 'me');
    await fireEvent.press(screen.getByTestId(TestIds.approval.row));
    await fireEvent.press(screen.getByTestId(TestIds.approval.option('none')));
    expect(m.setTaskApprover).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId(TestIds.approval.removeConfirm));
    expect(m.setTaskApprover).toHaveBeenLastCalledWith(expect.anything(), 'none');
  });

  it('without an approver there is no row; Add details offers it to who may choose', async () => {
    setup({}, { project: makeProject(people) });
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.approval.row)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.getByTestId(TestIds.approval.addDetails)).toBeOnTheScreen();
  });

  it('a Member who did not create the task is not offered it', async () => {
    setup(
      { creatorId: 'raj' },
      { project: makeProject({ ...people, ownerId: 'raj' }), role: 'member' },
    );
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    expect(screen.queryByTestId(TestIds.approval.addDetails)).toBeNull();
  });
});

describe('Needs a photo (KD-91)', () => {
  it('is turned on from Add details and off on its row', async () => {
    setup({});
    await render(<Screen />);
    expect(screen.queryByTestId(TestIds.photo.row)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.task.addDetails));
    await fireEvent.press(screen.getByTestId(TestIds.photo.addDetails));
    expect(m.setNeedsPhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }), true);
  });

  it('the row turns it off', async () => {
    setup({ needsPhoto: true });
    await render(<Screen />);
    await fireEvent.press(screen.getByTestId(TestIds.photo.row));
    expect(m.setNeedsPhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }), false);
  });

  it('says that the photo is on its way', async () => {
    setup({
      needsPhoto: true,
      assigneeIds: ['me'],
      completion: { mode: 'any', doneBy: {}, photos: { me: 'a1' } },
    } as never);
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.photo.callout)).toHaveTextContent(
      /Waiting for the photo.*Your photo is being sent/,
    );
  });

  it('a photo that is not on this phone can be taken again', async () => {
    jest.requireMock('@/data/attachments').useAttachments.mockReturnValue({
      data: [{ id: 'a1', uploaderId: 'me', name: 'p.jpg', mime: 'image/jpeg', storagePath: 's' }],
      loading: false,
      error: null,
    });
    setup({
      needsPhoto: true,
      assigneeIds: ['me'],
      completion: { mode: 'any', doneBy: {}, photos: { me: 'a1' } },
    } as never);
    await render(<Screen />);
    expect(screen.getByTestId(TestIds.photo.callout)).toHaveTextContent(/hasn't arrived yet/);
    await fireEvent.press(screen.getByTestId(TestIds.photo.newPhoto));
    expect(screen.getByTestId(TestIds.photo.sheet)).toBeTruthy();
  });
});
