/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { InboxRow } from './inbox-row';
import { mergeByTask, type InboxDoc } from '../domain/inbox-view';

// Usual text size (jest's own default is 200%).
let mockFontScale = 1;
let mockWidth = 390;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 800, scale: 2, fontScale: mockFontScale }),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  useAnimatedStyle: () => ({}),
}));
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/hooks/use-layout', () => ({
  useLayout: () => ({ wide: mockWidth >= 768, contentWidth: mockWidth - 88 }),
}));

const noop = () => {};
beforeEach(() => {
  mockFontScale = 1;
  mockWidth = 390;
  jest.clearAllMocks();
});

const person = { name: 'Karan', avatarUrl: null, dormant: false };
/** The one row that these docs make. */
const onPress = jest.fn();
const onToggleRead = jest.fn();
const onApprove = jest.fn();
const onSendBack = jest.fn();
const show = (docs: InboxDoc[], projectName: string | null = null, decidable = false) =>
  render(
    <InboxRow
      item={mergeByTask(docs)[0]!}
      nowMs={Date.UTC(2026, 11, 27, 4)}
      directory={{ nameOf: () => 'Karan', get: () => person } as never}
      formatTime={() => '8:00'}
      projectName={projectName}
      canOpenProject={false}
      decidable={decidable}
      onPress={onPress}
      onToggleRead={onToggleRead}
      onMenu={noop}
      onOpenProject={noop}
      onApprove={onApprove}
      onSendBack={onSendBack}
    />,
  );

it('gives every line of the daily summary its own room (KD-91)', async () => {
  const item = {
    id: 'digest_2026-12-27',
    groupKey: 'digest_2026-12-27',
    type: 'daily_summary',
    types: ['daily_summary'],
    count: 1,
    actorIds: [],
    excerpt: 'Overdue: Pay the rent and 92 more\nToday: Buy a router\nTo approve: Paint the wall',
    meta: { dueToday: 1, overdue: 93, approvals: 1, updates: 0, digestTime: '08:00' },
    readAt: null,
    createdAt: null,
  } as unknown as InboxDoc;
  await show([item]);
  for (const line of item.excerpt?.split('\n') ?? [])
    expect(screen.getByText(line, { includeHiddenElements: true }).props.numberOfLines).toBe(2);
});

it.each([1, 2])('cuts a 500-character task name, reads it out whole (text × %d)', async (scale) => {
  mockFontScale = scale;
  const title = 'x'.repeat(500);
  const item = {
    id: 'a',
    groupKey: 'a',
    type: 'status_moved',
    types: ['status_moved'],
    count: 1,
    actorIds: ['k'],
    excerpt: null,
    projectId: 'p1',
    meta: { taskTitle: title, projectName: 'y'.repeat(300) },
    last: { type: 'status_moved', actorId: 'k', meta: { statusName: 'Done' } },
    readAt: null,
    createdAt: null,
  } as unknown as InboxDoc;
  await show([item]);
  // The name is cut by its two lines, so what happened stays in sight.
  expect(screen.getByText(title).props.numberOfLines).toBe(2);
  expect(screen.getByText('Karan moved this to Done')).toBeTruthy();
  // Large text: the time is in front of the project, not beside the title.
  const place = screen.getByText(scale === 2 ? /^Now · y{300}$/ : /^y{300}$/);
  expect(place.props.numberOfLines).toBe(scale);
  expect(screen.queryAllByText('Now')).toHaveLength(scale === 2 ? 0 : 1);
  expect(
    screen.getByLabelText(new RegExp(`Unread. ${title}. Karan moved this to Done`)),
  ).toBeTruthy();
});

const doc = (id: string, type: string, over = {}) =>
  ({
    id,
    groupKey: 't1_today',
    type,
    types: [type],
    count: 1,
    actorIds: ['k'],
    excerpt: null,
    projectId: 'p1',
    taskId: 't1',
    meta: { taskTitle: 'Fix the gate' },
    readAt: null,
    createdAt: null,
    ...over,
  }) as unknown as InboxDoc;
const THREE = [
  doc('1', 'nudged'),
  doc('2', 'mentioned', { excerpt: 'Which one?' }),
  doc('3', 'nudged'),
  doc('4', 'assigned'),
  doc('5', 'completed', { readAt: { toMillis: () => 1 } }),
];

it('shows two things about a task on lines of their own, and how many more (KD-104)', async () => {
  await show(THREE, 'Home');
  for (const text of [
    'Fix the gate',
    'Karan nudged you · 2 times',
    'Karan mentioned you',
    '“Which one?”',
    'and 2 more',
    'Home',
  ])
    expect(screen.getByText(text)).toBeTruthy();
  expect(
    screen.getByLabelText(
      'Unread. Fix the gate. Karan nudged you · 2 times. Karan mentioned you. “Which one?” and 2 more. Home. Just now.',
    ),
  ).toBeTruthy();
});

it('wide windows say it on one line', async () => {
  mockWidth = 1280;
  await show(THREE, 'Home');
  const line = screen.getByText('Karan nudged you · 2 times · Karan mentioned you  “Which one?”');
  expect(line.props.numberOfLines).toBe(1);
  // Never cut with the line.
  expect(screen.getByText('and 2 more')).toBeTruthy();
  expect(screen.getByText('Fix the gate').props.numberOfLines).toBe(1);
});

describe('Approve and Send back (KD-104 slice 4)', () => {
  const ask = doc('1', 'approval_asked');
  const approve = TestIds.inbox.approve('t1_today');
  const sendBack = TestIds.inbox.sendBack('t1_today');

  it('only on a row that can be decided', async () => {
    await show([ask]);
    expect(screen.queryByTestId(approve)).toBeNull();
    expect(screen.queryByTestId(sendBack)).toBeNull();
    const row = screen.getByTestId(TestIds.inbox.row('t1_today'));
    expect(row.props.accessibilityActions).toHaveLength(1);
  });

  it.each([
    ['phone', 390, 1],
    ['phone, 200% text', 390, 2],
    ['tablet', 800, 1],
    ['wide', 1280, 1],
  ])('beside the row, not in it, named after the task: %s', async (_, width, scale) => {
    mockWidth = width;
    mockFontScale = scale;
    await show([ask], null, true);
    // A button inside the row's button would open the task too.
    const row = within(screen.getByTestId(TestIds.inbox.row('t1_today')));
    expect(row.queryByTestId(approve)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Approve: Fix the gate'));
    await fireEvent.press(screen.getByLabelText('Send back: Fix the gate'));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onSendBack).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    expect(onToggleRead).not.toHaveBeenCalled();
  });

  it('are actions of the row for a screen reader', async () => {
    await show([ask], null, true);
    const row = screen.getByTestId(TestIds.inbox.row('t1_today'));
    expect(row.props.accessibilityActions).toEqual([
      { name: 'toggleRead', label: 'Mark as read' },
      { name: 'approve', label: 'Approve' },
      { name: 'sendBack', label: 'Send back' },
    ]);
    for (const actionName of ['approve', 'sendBack'])
      await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName } });
    expect(onApprove).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(onSendBack).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });
});
