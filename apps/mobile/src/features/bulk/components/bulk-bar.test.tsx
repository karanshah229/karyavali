/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Dimensions } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import * as taskActions from '@/features/tasks/data/task-actions';
import { useAuthStore } from '@/stores/auth';

import { BulkBar } from './bulk-bar';
import { pinMany } from '../data/bulk-pins';
import { startBulkChange, type BulkTask } from '../data/bulk-write';
import { createSelection, selectionKey, type Selection } from '../selection';

jest.mock('../data/bulk-write', () => ({
  startBulkChange: jest.fn(),
  readTasksAgain: (_action: string, items: unknown) => Promise.resolve(items),
}));
jest.mock('../data/bulk-pins', () => ({ pinMany: jest.fn() }));
jest.mock('../hooks/use-bulk-move', () => ({
  useBulkMove: () => ({ allowed: false, pick: jest.fn(), element: null }),
}));
const mockShare = { allowed: false, open: jest.fn(), element: null };
jest.mock('../hooks/use-bulk-share', () => ({ useBulkShare: () => mockShare }));
jest.mock('../hooks/use-bulk-export', () => ({
  useBulkExport: () => ({ allowed: false, open: jest.fn(), element: null }),
}));
jest.mock('../hooks/use-bulk-copy', () => ({
  useBulkCopy: () => ({ allowed: false, open: jest.fn(), element: null }),
}));
jest.mock('../hooks/use-bulk-link', () => ({
  useBulkLink: () => ({ allowed: false, pick: jest.fn(), element: null }),
}));
jest.mock('@/features/tasks/data/nudge', () => ({ useNudgedTaskIds: () => new Set() }));
const mockDate = jest.fn();
let mockApplyDate: (kind: 'due', ms: number | null, hasTime: boolean) => void;
jest.mock('@/features/tasks/components/date-sheet', () => {
  const R = require('react');
  return {
    DateSheet: ({ ref, onApply }: { ref: unknown; onApply: typeof mockApplyDate }) => {
      R.useImperativeHandle(ref, () => ({ present: mockDate }));
      mockApplyDate = onApply;
      return null;
    },
  };
});
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
const mockPresent = jest.fn();
let mockPicked: unknown;
jest.mock('@/features/members/components/people-picker', () => {
  const R = require('react');
  return {
    PeoplePicker: ({ ref, onDone }: { ref: unknown; onDone(result: unknown): void }) => {
      R.useImperativeHandle(ref, () => ({
        present: (options: unknown) => {
          mockPresent(options);
          if (mockPicked) onDone(mockPicked);
        },
        dismiss: jest.fn(),
      }));
      return null;
    },
  };
});
jest.mock('@/features/members/data/invites', () => ({
  resolvePeople: () => Promise.resolve([{ personId: 'new', state: 'dormant' }]),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ name: `Name ${id}`, avatarUrl: null }) }),
}));
jest.mock('@/features/tasks/data/task-actions', () => ({
  setAssignees: jest.fn(),
  unassignMe: jest.fn(),
  setDate: jest.fn(),
  setPriority: jest.fn(),
  setTags: jest.fn(),
}));
let mockPinned = new Set<string>();
jest.mock('@/data', () => ({
  fetchTask: jest.fn(),
  newId: () => 'op',
  createTag: jest.fn(),
  usePinLookup: () => ({ projects: new Set(), tasks: mockPinned, pins: [] }),
  taskDueMs: jest.requireActual('@/data/dates').taskDueMs,
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/sheet-header', () => {
  const { View, Text } = require('react-native');
  const R = require('react');
  const Box = ({ children }: { children: unknown }) => R.createElement(View, null, children);
  return {
    SheetBody: Box,
    SheetFooter: Box,
    SheetHeader: ({ title }: { title: string }) => R.createElement(Text, null, title),
  };
});
jest.mock('@/components/ui/action-sheet', () => ({
  ControlledSheet: ({ open, children }: { open: boolean; children: unknown }) =>
    open ? children : null,
  ActionSheet: require('@/features/tasks/__fixtures__/stubs').ActionSheetStub,
}));

const T = TestIds.bulk;
const started = startBulkChange as jest.Mock;
const home = makeProject();
const shop = makeProject({ id: 'shop', name: 'Shop', ownerId: 'x' });

function setup(items: BulkTask[], filter: { shown: number; total: number } | null = null) {
  const byKey = new Map(items.map((i) => [selectionKey(i.task), i]));
  const selection: Selection = createSelection();
  selection.setShown([...byKey.keys()]);
  selection.selectAll();
  const single = {
    complete: jest.fn((_t: TaskDoc, done: () => void) => done()),
    move: jest.fn(),
  };
  const open = jest.fn();
  const element = (
    <BulkBar
      selection={selection}
      itemOf={(k) => byKey.get(k) ?? null}
      tasksIn={() => items.map((i) => i.task)}
      single={single}
      menuFor={() => [{ key: 'open', label: 'Open', testID: 'open', onPress: open }]}
      filter={filter}
    />
  );
  return { selection, single, open, element };
}
const mine = (id: string, patch: Partial<TaskDoc> = {}): BulkTask => ({
  task: makeTask({ id, title: `Task ${id}`, ...patch }),
  project: home,
  role: 'owner',
});
const theirs = (id: string): BulkTask => ({
  task: makeTask({ id, projectId: 'shop' }),
  project: shop,
  role: 'viewer',
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPicked = undefined;
  mockPinned = new Set();
  Dimensions.set({ window: { width: 900, height: 800, scale: 2, fontScale: 1 } });
  useAuthStore.setState({ pid: 'me' });
});

describe('BulkBar (KD-48)', () => {
  it('shares several tasks from More, also for a Viewer (KD-89)', async () => {
    mockShare.allowed = true;
    await render(setup([theirs('a'), theirs('b')]).element);
    await fireEvent.press(screen.getByTestId(T.more));
    await fireEvent.press(screen.getByTestId(T.share));
    expect(mockShare.open).toHaveBeenCalledTimes(1);
    mockShare.allowed = false;
  });

  it('says how many are selected and that the list is filtered', async () => {
    const { element } = setup([mine('a'), mine('b')], { shown: 2, total: 9 });
    await render(element);
    expect(screen.getByTestId(T.count)).toHaveTextContent('2 selected');
    expect(screen.getByTestId(T.filtered)).toHaveTextContent('Filtered · 2');
    await fireEvent(screen.getByTestId(T.bar), 'layout', {
      nativeEvent: { layout: { width: 900 } },
    });
    expect(screen.getByTestId(T.filtered)).toHaveTextContent('Filtered · 2 of 9 tasks shown');
    expect(screen.getByText('Change Status')).toBeOnTheScreen();
    expect(screen.getByText('Select all 2')).toBeOnTheScreen();
  });

  it('completes several tasks as one change and stops selecting', async () => {
    const { selection, element } = setup([mine('a'), mine('b')]);
    await render(element);
    await fireEvent.press(screen.getByTestId(T.complete));
    expect(started).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'complete', skipped: 0 }),
    );
    expect(selection.store.getState().active).toBe(false);
  });

  it('offers Reopen when every selected task is done', async () => {
    const done = { columnId: 'done', statusCategory: 'done' } as const;
    await render(setup([mine('a', done), mine('b', done)]).element);
    expect(screen.getByLabelText('Reopen')).toBeOnTheScreen();
  });

  it('tells what is skipped before saving; Cancel keeps the selection', async () => {
    const { selection, element } = setup([mine('a'), mine('b'), theirs('c')]);
    await render(element);
    await fireEvent.press(screen.getByTestId(T.complete));
    expect(screen.getByText('Complete 2 of 3 tasks?')).toBeOnTheScreen();
    expect(screen.getByText('1 is skipped: you can only view it.')).toBeOnTheScreen();
    expect(started).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(T.confirmCancel));
    expect(started).not.toHaveBeenCalled();
    expect(selection.store.getState().ids.size).toBe(3);
    await fireEvent.press(screen.getByTestId(T.complete));
    await fireEvent.press(screen.getByTestId(T.confirm));
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ skipped: 1 }));
  });

  it('changes the Status of one project; for several projects More says why it is missing', async () => {
    const one = setup([mine('a'), mine('b')]);
    const view = await render(one.element);
    await fireEvent.press(screen.getByTestId(T.changeStatus));
    await fireEvent.press(screen.getByTestId(TestIds.taskMenu.status('doing')));
    expect(started).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'status', columnId: 'doing' }),
    );
    await view.unmount();

    await render(setup([mine('a'), mine('b'), theirs('c')]).element);
    expect(screen.queryByTestId(T.changeStatus)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.more));
    expect(
      screen.getByText(
        'To change the Status or tags, or to move tasks, select tasks from one project only.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(T.tags)).toBeNull();
    expect(screen.getByTestId(T.due)).toBeOnTheScreen();
  });

  it('with one task ticked uses its ordinary actions, and More has the rest of its menu', async () => {
    const { single, open, selection, element } = setup([mine('a')]);
    await render(element);
    await fireEvent.press(screen.getByTestId(T.more));
    expect(screen.getByText('Task a')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('open'));
    expect(open).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(T.complete));
    expect(single.complete).toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
    expect(selection.store.getState().active).toBe(false);
  });

  const wide = (width = 900) =>
    fireEvent(screen.getByTestId(T.bar), 'layout', { nativeEvent: { layout: { width } } });

  it('has as many actions in the bar as fit: Assign third, Archive fourth', async () => {
    await render(setup([mine('a'), mine('b')]).element);
    const inBar = () => [T.complete, T.changeStatus, T.assign, T.archive].map(shows);
    const shows = (id: string) => screen.queryByTestId(id) !== null;
    // Icons only.
    await wide(339);
    expect(inBar()).toEqual([true, true, false, false]);
    await wide(340);
    expect(inBar()).toEqual([true, true, true, false]);
    // With words (German needs the room).
    await wide(799);
    expect(inBar()).toEqual([true, true, false, false]);
    await wide(800);
    expect(inBar()).toEqual([true, true, true, false]);
    await wide(960);
    expect(inBar()).toEqual([true, true, true, true]);
    await wide(799);
    await fireEvent.press(screen.getByTestId(T.more));
    expect(screen.getByTestId(T.archive)).toBeOnTheScreen();
  });

  it('archives several tasks after asking; the button is in More on a phone, in the bar on wide', async () => {
    const { selection, element } = setup([mine('a'), mine('b'), theirs('c')]);
    await render(element);
    await wide(390);
    // Three places: Complete, Assign, and Archive where Change Status can't be (two projects).
    await fireEvent.press(screen.getByTestId(T.archive));
    expect(screen.getByText('Archive 2 of 3 tasks?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'They move to Archived tasks. You can restore them anytime.\n1 is skipped: you can only view it.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.confirmCancel));
    expect(started).not.toHaveBeenCalled();
    expect(selection.store.getState().ids.size).toBe(3);
    await fireEvent.press(screen.getByTestId(T.archive));
    await fireEvent.press(screen.getByTestId(T.confirm));
    expect(started).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'archive', skipped: 1 }),
    );
    expect(selection.store.getState().active).toBe(false);
  });

  it('deletes with the subtasks: the question counts them, the write leaves them to their parent', async () => {
    const child = mine('kid', { parentId: 'a', ancestorIds: ['a'] });
    const linked = mine('link', { kind: 'mirror' });
    await render(setup([mine('a'), mine('b'), child, linked]).element);
    expect(screen.queryByTestId(T.delete)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.more));
    await fireEvent.press(screen.getByTestId(T.delete));
    expect(screen.getByText('Delete 3 tasks?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'They and their 1 subtask are removed for everyone. Owners and Members can restore them from Deleted tasks.\n1 is a Linked task: it is removed here, its original stays.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(T.confirm));
    const [{ items }] = started.mock.calls[0] as [{ items: BulkTask[] }];
    expect(items.map((i) => i.task.id)).toEqual(['a', 'b', 'link']);
  });

  it('offers Unarchive, without a question, when every selected task is archived (Search)', async () => {
    const old = { archived: true };
    await render(setup([mine('a', old), mine('b', old)]).element);
    await wide();
    expect(screen.queryByTestId(T.complete)).toBeNull();
    await fireEvent.press(screen.getByText('Unarchive'));
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ action: 'unarchive' }));
  });

  it('hides the actions a Viewer has no access to', async () => {
    await render(setup([theirs('c'), theirs('d')]).element);
    expect(screen.queryByTestId(T.archive)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.more));
    expect(screen.queryByTestId(T.archive)).toBeNull();
    expect(screen.queryByTestId(T.delete)).toBeNull();
    expect(screen.queryByTestId(T.complete)).toBeNull();
    expect(screen.queryByTestId(T.changeStatus)).toBeNull();
  });

  it('keeps the buttons, disabled, when nothing is ticked', async () => {
    const { selection, element } = setup([mine('a')]);
    await render(element);
    await act(async () => selection.toggle('home/a'));
    expect(screen.getByTestId(T.count)).toHaveTextContent('0 selected');
    expect(screen.getByTestId(T.complete)).toBeDisabled();
    expect(screen.getByTestId(T.changeStatus)).toBeDisabled();
  });

  describe('Assign, Unassign and Unassign me (KD-59)', () => {
    const on = (...assigneeIds: string[]) => ({ assigneeIds });
    const person = (id: string) => ({ key: id, personId: id, state: 'active', name: id });

    it('adds the picked people as one change; nobody is ticked to start with', async () => {
      mockPicked = { mode: 'assign', selected: [person('kim')], added: [person('kim')] };
      const has = mine('b', on('kim'));
      const { selection, element } = setup([mine('a', on('asha')), has]);
      await render(element);
      await wide();
      await fireEvent.press(screen.getByTestId(T.assign));
      const [options] = mockPresent.mock.calls[0] as [Record<string, unknown>];
      expect(options).toMatchObject({
        mode: 'assign',
        projectId: 'home',
        addingNote: 'They are added to 2 tasks. People already assigned stay.',
      });
      expect(options.initialIds).toBeUndefined();
      // "b" has Kim already: no change there, and nothing to ask.
      const [request] = started.mock.calls[0] as [{ items: BulkTask[] }];
      expect(request).toMatchObject({ action: 'assign', personIds: ['kim'], skipped: 0 });
      expect(request.items.map((i) => i.task.id)).toEqual(['a']);
      expect(selection.store.getState().active).toBe(false);
    });

    it('someone not on Karyavali yet is added as a second change once the server knows them', async () => {
      const later = { key: '+919800000001', phoneE164: '+919800000001', name: 'New' };
      mockPicked = { mode: 'assign', selected: [person('kim'), later], added: [] };
      await render(setup([mine('a', on('kim')), mine('b')]).element);
      await wide();
      await fireEvent.press(screen.getByTestId(T.assign));
      await act(async () => {});
      const calls = started.mock.calls.map(
        ([r]) => r as { personIds: string[]; items: BulkTask[] },
      );
      expect(calls.map((c) => [c.personIds, c.items.map((i) => i.task.id)])).toEqual([
        [['kim'], ['b']],
        [['new'], ['a', 'b']],
      ]);
      // One invite offer for them, with the second change.
      expect(started.mock.calls.map(([r]) => !!(r as { onInvite?: unknown }).onInvite)).toEqual([
        false,
        true,
      ]);
    });

    it('lists no project people when the tasks are from several projects', async () => {
      const other: BulkTask = { ...theirs('c'), role: 'member' };
      await render(setup([mine('a'), other]).element);
      await wide();
      await fireEvent.press(screen.getByTestId(T.assign));
      expect(mockPresent).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: '', personal: true }),
      );
    });

    it('one task: the picker shows its people, and saves as from its own page', async () => {
      mockPicked = {
        mode: 'assign',
        selected: [person('kim')],
        added: [person('kim')],
        alsoAddToProject: false,
      };
      await render(setup([mine('a', on('asha'))]).element);
      await wide();
      await fireEvent.press(screen.getByTestId(T.assign));
      expect(mockPresent).toHaveBeenCalledWith(expect.objectContaining({ initialIds: ['asha'] }));
      expect(taskActions.setAssignees).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'a' }),
        ['kim'],
        expect.anything(),
      );
      expect(started).not.toHaveBeenCalled();
    });

    it('unassigns the ticked people, from the tasks they are on', async () => {
      await render(setup([mine('a', on('asha', 'kim')), mine('b', on('kim')), mine('c')]).element);
      await fireEvent.press(screen.getByTestId(T.more));
      await fireEvent.press(screen.getByTestId(T.unassign));
      expect(screen.getByText('On 2 of 3 tasks')).toBeOnTheScreen();
      expect(screen.getByTestId(T.unassignDone)).toBeDisabled();
      await fireEvent.press(screen.getByTestId(T.unassignRow('asha')));
      await fireEvent.press(screen.getByTestId(T.unassignDone));
      const [request] = started.mock.calls[0] as [{ items: BulkTask[] }];
      expect(request).toMatchObject({ action: 'unassign', personIds: ['asha'] });
      expect(request.items.map((i) => i.task.id)).toEqual(['a']);
    });

    it('Unassign me asks, and says how many tasks go out of sight', async () => {
      const outside = (id: string): BulkTask => ({
        task: makeTask({ id, projectId: 'shop', creatorId: 'x', ...on('me') }),
        project: shop,
        role: null,
      });
      await render(setup([mine('a', on('me')), outside('b'), outside('c'), mine('d')]).element);
      await fireEvent.press(screen.getByTestId(T.more));
      await fireEvent.press(screen.getByTestId(T.unassignMe));
      expect(screen.getByText('Unassign yourself from 3 tasks?')).toBeOnTheScreen();
      expect(screen.getByText('You will no longer see 2 of them.')).toBeOnTheScreen();
      expect(started).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId(T.confirm));
      expect(started).toHaveBeenCalledWith(expect.objectContaining({ action: 'unassign_me' }));
    });

    it('is not offered where nobody, or not I, is assigned', async () => {
      await render(setup([mine('a'), mine('b')]).element);
      await fireEvent.press(screen.getByTestId(T.more));
      expect(screen.queryByTestId(T.unassign)).toBeNull();
      expect(screen.queryByTestId(T.unassignMe)).toBeNull();
    });
  });

  describe('Due date, Priority, Tags and Pin (KD-60)', () => {
    const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();
    const dueOn = (day: string, extra: Partial<TaskDoc> = {}) => ({
      dueAt: Date.parse(`${day}T12:00:00Z`) as never,
      dueDate: day,
      ...extra,
    });
    const press = async (id: string) => {
      await fireEvent.press(screen.getByTestId(T.more));
      await fireEvent.press(screen.getByTestId(id));
    };
    const requested = () =>
      started.mock.calls.map(([r]) => {
        const { action, fields, items, skipped } = r as {
          action: string;
          fields: unknown;
          items: BulkTask[];
          skipped: number;
        };
        return { action, fields, ids: items.map((i) => i.task.id), skipped };
      });

    it('sets a day on all, keeping times; says so when a task has one', async () => {
      const timed = { dueAt: noon(2026, 11, 28) as never, dueHasTime: true };
      const { selection, element } = setup([mine('a', dueOn('2026-12-28')), mine('b', timed)]);
      await render(element);
      await press(T.due);
      expect(mockDate).toHaveBeenCalledWith(
        expect.objectContaining({
          valueMs: noon(2026, 11, 28),
          hasTime: false,
          several: expect.objectContaining({ note: 'Tasks that have a time keep it.' }),
        }),
      );
      await act(async () => mockApplyDate('due', noon(2027, 0, 2), false));
      await act(async () => mockApplyDate('due', new Date(2027, 0, 2, 9, 5).getTime(), true));
      expect(requested().map((r) => r.fields)).toEqual([
        { due: { kind: 'day', day: '2027-01-02', time: null } },
        { due: { kind: 'day', day: '2027-01-02', time: '09:05' } },
      ]);
      expect(selection.store.getState().active).toBe(false);
    });

    it('leaves repeating tasks out of a due date, and says why (KD-86)', async () => {
      const recurrence = { freq: 'weekly', seriesId: 'a' } as never;
      await render(setup([mine('a', { recurrence }), mine('b')]).element);
      await press(T.due);
      await act(async () => mockApplyDate('due', noon(2027, 0, 2), false));
      expect(started).not.toHaveBeenCalled();
      expect(screen.getByText('1 is skipped: repeating tasks have no due date.')).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId(T.confirm));
      expect(requested()[0]).toMatchObject({ action: 'due', ids: ['b'], skipped: 1 });
    });

    it('only repeating tasks: no Due date, Priority and Tags as before (KD-86)', async () => {
      const recurrence = { freq: 'weekly', seriesId: 'a' } as never;
      await render(setup([mine('a', { recurrence }), mine('b', { recurrence })]).element);
      await fireEvent.press(screen.getByTestId(T.more));
      expect(screen.queryByTestId(T.due)).toBeNull();
      expect(screen.getByTestId(T.priority)).toBeOnTheScreen();
      expect(screen.getByTestId(T.tags)).toBeOnTheScreen();
    });

    it('moves by days, earlier or later; tasks without a date are skipped, after asking', async () => {
      await render(setup([mine('a', dueOn('2026-12-28')), mine('b')]).element);
      await press(T.due);
      const [open] = mockDate.mock.calls[0] as [{ several: { move: { onPress(): void } } }];
      await act(async () => open.several.move.onPress());
      await fireEvent.press(screen.getByTestId(T.moveDaysTo('earlier')));
      await fireEvent.press(screen.getByTestId(T.moveDaysQuick(7)));
      await fireEvent.press(screen.getByTestId(`${T.moveDaysCount}-increase`));
      await fireEvent.press(screen.getByTestId(T.moveDaysDone));
      expect(screen.getByText('Change the due date of 1 of 2 tasks?')).toBeOnTheScreen();
      expect(screen.getByText('1 is skipped: it has no due date.')).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId(T.confirm));
      expect(requested()).toEqual([
        { action: 'due', fields: { due: { kind: 'move', days: -8 } }, ids: ['a'], skipped: 1 },
      ]);
    });

    it('offers no moving when none has a date', async () => {
      await render(setup([mine('a'), mine('b')]).element);
      await press(T.due);
      expect(mockDate).toHaveBeenCalledWith(
        expect.objectContaining({ several: { move: null, note: null } }),
      );
    });

    it('sets the Priority on the tasks that have another one', async () => {
      await render(setup([mine('a', { priority: 'high' }), mine('b')]).element);
      await press(T.priority);
      await fireEvent.press(screen.getByTestId(TestIds.task.priorityOption('high')));
      expect(requested()).toEqual([
        { action: 'priority', fields: { priority: 'high' }, ids: ['b'], skipped: 0 },
      ]);
    });

    it('one task is saved as from its own page', async () => {
      const { selection, element } = setup([mine('a')]);
      await render(element);
      await press(T.priority);
      await fireEvent.press(screen.getByTestId(TestIds.task.priorityOption('low')));
      expect(taskActions.setPriority).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'a' }),
        'low',
      );
      expect(started).not.toHaveBeenCalled();
      expect(selection.store.getState().active).toBe(false);
    });

    it('pins those not pinned yet, also for a Viewer; Unpin when all are', async () => {
      mockPinned = new Set(['shop/c']);
      const view = await render(setup([theirs('c'), theirs('d')]).element);
      await press(T.pin);
      expect(pinMany).toHaveBeenCalledWith([expect.objectContaining({ id: 'd' })], true, []);
      await view.unmount();

      mockPinned = new Set(['shop/c', 'shop/d']);
      const { selection, element } = setup([theirs('c'), theirs('d')]);
      await render(element);
      await fireEvent.press(screen.getByLabelText('Unpin'));
      expect((pinMany as jest.Mock).mock.calls[1]?.slice(1)).toEqual([false, []]);
      expect(selection.store.getState().active).toBe(false);
    });

    it('is not for a Viewer, except Pin', async () => {
      await render(setup([theirs('c'), theirs('d')]).element);
      await fireEvent.press(screen.getByTestId(T.more));
      for (const id of [T.due, T.priority, T.tags]) expect(screen.queryByTestId(id)).toBeNull();
    });
  });

  it('has Nudge in the bar when it is wide, else first in More (KD-61)', async () => {
    const { element } = setup([
      mine('a', { assigneeIds: ['me', 'bob'] }),
      mine('b', { assigneeIds: ['bob'] }),
    ]);
    await render(element);
    const layout = (width: number) =>
      fireEvent(screen.getByTestId(T.bar), 'layout', { nativeEvent: { layout: { width } } });
    await layout(1200);
    for (const word of ['Complete', 'Change Status', 'Assign', 'Nudge', 'Archive'])
      expect(screen.getByText(word)).toBeOnTheScreen();
    await layout(330);
    expect(screen.queryByTestId(T.nudge)).toBeNull();
    await fireEvent.press(screen.getByTestId(T.more));
    expect(screen.getByTestId(T.nudge)).toBeOnTheScreen();
  });
});
