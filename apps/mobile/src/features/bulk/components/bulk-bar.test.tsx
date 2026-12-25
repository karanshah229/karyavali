/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Dimensions } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { BulkBar } from './bulk-bar';
import { startBulkChange, type BulkTask } from '../data/bulk-write';
import { createSelection, selectionKey, type Selection } from '../selection';

jest.mock('../data/bulk-write', () => ({ startBulkChange: jest.fn() }));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => ({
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
  Dimensions.set({ window: { width: 900, height: 800, scale: 2, fontScale: 1 } });
  useAuthStore.setState({ pid: 'me' });
});

describe('BulkBar (KD-48)', () => {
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
      screen.getByText('To change the Status, select tasks from one project only.'),
    ).toBeOnTheScreen();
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

  it('has Archive in the bar from 800, below that in More (German needs the room)', async () => {
    await render(setup([mine('a'), mine('b')]).element);
    await wide(799);
    expect(screen.queryByTestId(T.archive)).toBeNull();
    await wide(800);
    expect(screen.getByTestId(T.archive)).toBeOnTheScreen();
    await wide(799);
    await fireEvent.press(screen.getByTestId(T.more));
    expect(screen.getByTestId(T.archive)).toBeOnTheScreen();
  });

  it('archives several tasks after asking; the button is in More on a phone, in the bar on wide', async () => {
    const { selection, element } = setup([mine('a'), mine('b'), theirs('c')]);
    await render(element);
    // Two places: Complete, and Archive where Change Status can't be (two projects).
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
});
