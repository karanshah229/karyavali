import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { defaultColumns } from '@karyavali/shared';

import { Chip } from '@/components/ui/chip';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TestIds } from '@/constants/test-ids';
import { toTaskDoc } from '@/data/mappers';

import { ListTaskRow } from './list-view';
import { TaskCardBody } from './task-card';
import { cardInfo } from '../domain/card';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success' },
}));

const ctx = {
  projectKey: 'HOME',
  columns: defaultColumns(),
  tags: { a: { name: 'Errand', color: 'blue' } },
  children: new Map(),
  pinned: new Set<string>(),
  failed: new Set<string>(),
  nowMs: Date.now(),
};

describe('TaskCardBody', () => {
  it('shows the title, Pending chip and tags', async () => {
    const info = cardInfo(
      toTaskDoc('home', 't', { title: 'Buy router', columnId: 'todo', tagIds: ['a'] }),
      ctx,
    );
    await render(<TaskCardBody info={info} />);
    expect(screen.getByText('Buy router')).toBeTruthy();
    expect(screen.getByText('Pending', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Errand', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows the short id once synced', async () => {
    const info = cardInfo(toTaskDoc('home', 't', { title: 'X', columnId: 'todo', number: 7 }), ctx);
    await render(<TaskCardBody info={info} />);
    expect(screen.getByText('HOME-7', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Pending', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Chip and SegmentedControl', () => {
  it('chip exposes selected state and a badge in its label', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Filter" badge={2} selected onPress={onPress} testID="chip" />);
    const chip = screen.getByTestId('chip');
    expect(chip.props.accessibilityLabel).toBe('Filter, 2 active');
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalled();
  });

  it('segmented control changes value and marks the selected tab', async () => {
    const onChange = jest.fn();
    await render(
      <SegmentedControl<'board' | 'list'>
        accessibilityLabel="View"
        value="board"
        onChange={onChange}
        options={[
          { value: 'board', label: 'Board', testID: 'seg-board' },
          { value: 'list', label: 'List', testID: 'seg-list' },
        ]}
      />,
    );
    expect(screen.getByTestId('seg-board').props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByTestId('seg-list'));
    expect(onChange).toHaveBeenCalledWith('list');
  });
});

describe('ListTaskRow completion circle (J3 List view)', () => {
  const task = toTaskDoc('home', 't', { title: 'Buy router', columnId: 'todo', number: 7 });
  const info = cardInfo(task, ctx);

  it('completes through the shared handler when the row may be completed (assigned Viewer)', async () => {
    const onAction = jest.fn();
    await render(<ListTaskRow task={task} info={info} canComplete onAction={onAction} />);
    fireEvent.press(screen.getByTestId(TestIds.listView.circle('t')));
    expect(onAction).toHaveBeenCalledWith(task, { kind: 'complete' });
  });

  it('the row press spans the circle column; the circle is a sibling, not inside it (KD-35)', async () => {
    const onAction = jest.fn();
    await render(<ListTaskRow task={task} info={info} canComplete onAction={onAction} />);
    const row = screen.getByTestId(TestIds.listView.row('t'));
    const circle = screen.getByTestId(TestIds.listView.circle('t'));
    // The highlight sits on the row pressable, which starts at the row's edge (4 in, like the
    // circle) and holds the empty 48 column the circle is laid over.
    expect(row.props.className).toContain('active:bg-accent');
    expect(row.props.className).toContain('pl-1');
    expect(screen.queryAllByTestId(TestIds.listView.circle('t'))).toHaveLength(1);
    let node = circle.parent;
    let overlay: typeof node = null;
    while (node) {
      expect(node).not.toBe(row);
      if (!overlay && node.props.collapsable === false) overlay = node;
      node = node.parent;
    }
    // Android sorts screen-reader children by position (left edge first): the circle sits in a
    // row-sized overlay that stays a native view and lets touches through, so it is read first.
    expect(overlay?.props.className).toContain('inset-0');
    expect(overlay?.props.pointerEvents).toBe('box-none');
    await fireEvent.press(circle);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith(task, { kind: 'complete' });
    await fireEvent.press(row);
    expect(onAction).toHaveBeenLastCalledWith(task, { kind: 'open' });
  });

  it('is disabled when the row may not be completed', async () => {
    await render(<ListTaskRow task={task} info={info} canComplete={false} onAction={jest.fn()} />);
    expect(screen.getByTestId(TestIds.listView.circle('t')).props.accessibilityState).toMatchObject(
      {
        disabled: true,
      },
    );
  });
});
