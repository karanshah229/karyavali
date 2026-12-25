/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { localDayKey } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import { CalendarView, DAY_NUMBER_MAX_FONT_SCALE } from './calendar-view';
import { TableView } from './table-view';
import { TaskCardBody } from './task-card';
import { viewMenuSection } from './view-switcher';
import { cardInfo } from '../domain/card';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
jest.mock('react-native-reanimated', () => {
  const { View, ScrollView } = require('react-native');
  const value = <T,>(v: T) => ({ get: () => v, set: () => undefined, value: v });
  return {
    __esModule: true,
    default: { View, ScrollView },
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    useAnimatedScrollHandler: () => () => undefined,
  };
});
// react-native's jest setup reports font scale 2; this test file sets it where it matters (the
// module the hook comes from: spying on the barrel export does not reach components).
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 750, height: 1334, scale: 2, fontScale: 2 })),
}));
const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;
jest.mock('expo-localization', () => ({ getCalendars: () => [{ firstWeekday: 2 }] }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain }) as Record<
    string,
    unknown
  >;
  return {
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: {
      Pan: () => chain,
      Tap: () => chain,
      LongPress: () => chain,
      Race: () => chain,
    },
  };
});

const project = makeProject();
const NOW = new Date(2026, 11, 5, 10).getTime();

function linked(over: Partial<TaskDoc> = {}): TaskDoc {
  return makeTask({
    id: 'mirror_work__w4',
    kind: 'mirror',
    title: 'Fix printer',
    number: null,
    columnId: 'doing',
    statusCategory: 'in_progress',
    source: { projectId: 'work', taskId: 'w4' },
    linkState: 'live',
    snapshot: {
      title: 'Fix printer',
      statusLabel: 'Review',
      statusCategory: 'in_progress',
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
      shortId: 'WORK-4',
      projectName: 'Work',
      projectColor: null,
      archived: false,
      updatedAt: ts(0),
    },
    ...over,
  } as Partial<TaskDoc>);
}

const cardCtx = {
  projectKey: 'HOME',
  columns: project.columns,
  tags: project.tags,
  children: new Map(),
  pinned: new Set<string>(),
  failed: new Set<string>(),
  nowMs: NOW,
};

describe('Linked task card (12A.6)', () => {
  it('shows the layers meta and greys out when stopped', async () => {
    await render(<TaskCardBody info={cardInfo(linked(), cardCtx)} />);
    expect(screen.getByText('Work · Review', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByTestId(TestIds.linked.cardMeta('mirror_work__w4'), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    await render(<TaskCardBody info={cardInfo(linked({ linkState: 'frozen' }), cardCtx)} />);
    expect(screen.getByText('No longer updated', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('View group in the project ⋯ menu (12A.9, F-5f)', () => {
  const { ActionSheet } = require('@/components/ui/action-sheet');

  it('lists all five views with the current one checked and picks another', async () => {
    const onChange = jest.fn();
    await render(
      <ActionSheet open onClose={jest.fn()} sections={[viewMenuSection('list', onChange)]} />,
    );
    expect(screen.getByText('View')).toBeTruthy();
    expect(screen.getByTestId(TestIds.project.viewList).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByTestId(TestIds.project.viewBoard).props.accessibilityState).toMatchObject({
      checked: false,
    });
    for (const id of [TestIds.views.table, TestIds.views.calendar, TestIds.views.swimlanes]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    await fireEvent.press(screen.getByTestId(TestIds.views.table));
    expect(onChange).toHaveBeenCalledWith('table');
  });

  it('does nothing when the current view is picked again', async () => {
    const onChange = jest.fn();
    viewMenuSection('board', onChange).actions[0]!.onPress();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('TableView (12A.10)', () => {
  const ctx = {
    projectKey: 'HOME',
    statusName: (id: string) => project.columns.find((c) => c.id === id)?.name ?? '',
    tags: project.tags,
    personName: () => 'Amit',
    nowMs: NOW,
  };

  it('sorts from the header, opens cells and labels rows', async () => {
    const onHeaderSort = jest.fn();
    const onEdit = jest.fn();
    const onOpen = jest.fn();
    const task = makeTask({ priority: 'high' });
    await render(
      <TableView
        tasks={[task, linked()]}
        columns={['status', 'due', 'priority']}
        filters={{ sort: 'manual', direction: 'asc' }}
        ctx={ctx}
        canEdit
        canWork={() => true}
        onHeaderSort={onHeaderSort}
        onColumns={jest.fn()}
        onHold={jest.fn()}
        onOpen={onOpen}
        onComplete={jest.fn()}
        onEdit={onEdit}
        onAddTask={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId(TestIds.table.header('due')));
    expect(onHeaderSort).toHaveBeenCalledWith('due');
    await fireEvent.press(
      screen.getByTestId(TestIds.table.cell('t1', 'priority'), { includeHiddenElements: true }),
    );
    expect(onEdit).toHaveBeenCalledWith(task, 'priority');
    // Linked task: due date read-only → opens T3; no completion circle.
    await fireEvent.press(
      screen.getByTestId(TestIds.table.cell('mirror_work__w4', 'due'), {
        includeHiddenElements: true,
      }),
    );
    expect(onOpen).toHaveBeenCalled();
    expect(screen.queryByTestId(TestIds.table.circle('mirror_work__w4'))).toBeNull();
    expect(screen.getByLabelText('Buy router. Status To do. Priority High.')).toBeTruthy();
    expect(screen.getByTestId(TestIds.table.count)).toHaveTextContent('2 tasks');
  });
});

describe('CalendarView (12A.11)', () => {
  const today = localDayKey(Date.now());
  const base = {
    infos: new Map(),
    canEdit: true,
    noResults: null,
    nowMs: Date.now(),
    onAction: jest.fn(),
    onReschedule: jest.fn(),
    onAddTask: jest.fn(),
  };

  it('opens on today with its agenda and the undated footer', async () => {
    const due = makeTask({
      id: 'due',
      title: 'Pay rent',
      dueAt: ts(new Date().setHours(12, 0, 0, 0)),
    });
    const undated = makeTask({ id: 'nodate', title: 'Someday' });
    await render(<CalendarView {...base} tasks={[due, undated]} />);
    expect(screen.getByTestId(TestIds.calendar.day(today)).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId(TestIds.calendar.row('due'))).toBeTruthy();
    expect(screen.getByText('No due date · 1')).toBeTruthy();
    expect(screen.queryByTestId(TestIds.calendar.noDateRow('nodate'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.calendar.noDate));
    expect(screen.getByTestId(TestIds.calendar.noDateRow('nodate'))).toBeTruthy();
  });

  it('shows the empty state, or a "Nothing due." row and "+ Add task" on an empty day', async () => {
    const onAddTask = jest.fn();
    await render(<CalendarView {...base} onAddTask={onAddTask} tasks={[makeTask()]} />);
    expect(screen.getByTestId(TestIds.calendar.empty)).toBeTruthy();
    const other = makeTask({ id: 'x', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) });
    await render(<CalendarView {...base} onAddTask={onAddTask} tasks={[other]} />);
    // An empty day is one muted row, not the full empty state (KD-10.13).
    expect(screen.getByTestId(TestIds.calendar.nothingDue)).toHaveTextContent('Nothing due.');
    expect(screen.queryByTestId(TestIds.calendar.empty)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.calendar.addTask));
    expect(onAddTask).toHaveBeenCalledWith(today);
    // Viewers: the row without "Add task".
    await render(<CalendarView {...base} canEdit={false} tasks={[other]} />);
    expect(screen.getByTestId(TestIds.calendar.nothingDue)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.calendar.addTask)).toBeNull();
  });

  it('keeps two-digit dates whole at large text (one line, capped growth)', async () => {
    await render(<CalendarView {...base} tasks={[]} />);
    const date = String(new Date().getDate());
    const number = within(screen.getByTestId(TestIds.calendar.day(today))).getByText(date);
    expect(number.props.numberOfLines).toBe(1);
    expect(number.props.maxFontSizeMultiplier).toBe(DAY_NUMBER_MAX_FONT_SCALE);
  });

  it('agenda rows use the task row frame: the status grows with the text like the circle', async () => {
    const due = makeTask({ id: 'due', title: 'Pay rent', dueAt: ts(new Date().setHours(12)) });
    const iconSizes = async (fontScale: number) => {
      useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale });
      await render(<CalendarView {...base} tasks={[due]} />);
      type Node = { props: Record<string, unknown>; children: unknown[] };
      const row = screen.getByTestId(TestIds.calendar.row('due')) as unknown as Node;
      // The 48 leading column of a task row, then the status icon in it.
      const leading = row.children[0] as Node;
      expect(leading.props.className).toContain('size-12');
      return leading.children.map((icon) => (icon as Node).props.width);
    };
    // 24 like the completion circle at 100 %, 36 at 200 % (capped at 1.5x, KD-13).
    expect(await iconSizes(1)).toEqual([24]);
    expect(await iconSizes(2)).toEqual([36]);
    useWindowDimensions.mockReturnValue({ width: 750, height: 1334, scale: 2, fontScale: 2 });
  });
});
