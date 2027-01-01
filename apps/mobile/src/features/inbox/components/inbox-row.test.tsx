/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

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

jest.mock('@/hooks/use-layout', () => ({ useLayout: () => ({ wide: mockWidth >= 768 }) }));

const noop = () => {};
beforeEach(() => {
  mockFontScale = 1;
  mockWidth = 390;
});

const person = { name: 'Karan', avatarUrl: null, dormant: false };
/** The one row that these docs make. */
const show = (docs: InboxDoc[], projectName: string | null = null) =>
  render(
    <InboxRow
      item={mergeByTask(docs)[0]!}
      nowMs={Date.UTC(2026, 11, 27, 4)}
      directory={{ nameOf: () => 'Karan', get: () => person } as never}
      formatTime={() => '8:00'}
      projectName={projectName}
      canOpenProject={false}
      onPress={noop}
      onToggleRead={noop}
      onMenu={noop}
      onOpenProject={noop}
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
