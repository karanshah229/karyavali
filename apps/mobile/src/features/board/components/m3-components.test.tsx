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
import { isCompactSwitcher, ViewSwitcher } from './view-switcher';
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

describe('ViewSwitcher (12A.9)', () => {
  const RN = require('react-native');
  let spy: jest.SpyInstance | null = null;
  beforeEach(() => {
    spy = jest
      .spyOn(RN, 'useWindowDimensions')
      .mockReturnValue({ width: 400, height: 800, scale: 2, fontScale: 1 });
  });
  afterEach(() => spy?.mockRestore());

  it('is one menu button at large text or narrow widths', () => {
    expect(isCompactSwitcher(320, 1)).toBe(true);
    expect(isCompactSwitcher(400, 1.4)).toBe(true);
    expect(isCompactSwitcher(400, 1)).toBe(false);
  });

  it('opens More and picks Table', async () => {
    const onChange = jest.fn();
    await render(<ViewSwitcher value="board" onChange={onChange} />);
    expect(screen.getByTestId(TestIds.views.more).props.accessibilityLabel).toBe(
      'More views, menu',
    );
    await fireEvent.press(screen.getByTestId(TestIds.views.more));
    await fireEvent.press(screen.getByTestId(TestIds.views.table));
    expect(onChange).toHaveBeenCalledWith('table');
  });

  it('shows the active More view in the third segment', async () => {
    await render(<ViewSwitcher value="calendar" onChange={jest.fn()} />);
    const more = screen.getByTestId(TestIds.views.more);
    expect(more.props.accessibilityState).toMatchObject({ selected: true });
    expect(more.props.accessibilityLabel).toBe('Calendar, selected, more views menu');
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

  it('shows the empty state and "+ Add task" on a day with nothing due', async () => {
    const onAddTask = jest.fn();
    await render(<CalendarView {...base} onAddTask={onAddTask} tasks={[makeTask()]} />);
    expect(screen.getByTestId(TestIds.calendar.empty)).toBeTruthy();
    const other = makeTask({ id: 'x', dueAt: ts(new Date(2020, 0, 1, 12).getTime()) });
    await render(<CalendarView {...base} onAddTask={onAddTask} tasks={[other]} />);
    await fireEvent.press(screen.getByTestId(TestIds.calendar.addTask));
    expect(onAddTask).toHaveBeenCalledWith(today);
  });

  it('keeps two-digit dates whole at large text (one line, capped growth)', async () => {
    await render(<CalendarView {...base} tasks={[]} />);
    const date = String(new Date().getDate());
    const number = within(screen.getByTestId(TestIds.calendar.day(today))).getByText(date);
    expect(number.props.numberOfLines).toBe(1);
    expect(number.props.maxFontSizeMultiplier).toBe(DAY_NUMBER_MAX_FONT_SCALE);
  });
});
