/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { InboxRow } from './inbox-row';

import type { InboxDoc } from '../domain/inbox-view';

// Usual text size (jest's own default is 200%).
let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 800, scale: 2, fontScale: mockFontScale }),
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

const noop = () => {};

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
  await render(
    <InboxRow
      item={item}
      nowMs={Date.UTC(2026, 11, 27, 4)}
      directory={{ nameOf: () => '', avatarOf: () => null } as never}
      formatTime={() => '8:00'}
      projectName={null}
      canOpenProject={false}
      onPress={noop}
      onToggleRead={noop}
      onMenu={noop}
      onOpenProject={noop}
    />,
  );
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
  const person = { name: 'Karan', avatarUrl: null, dormant: false };
  await render(
    <InboxRow
      item={item}
      nowMs={Date.UTC(2026, 11, 27, 4)}
      directory={{ nameOf: () => 'Karan', get: () => person } as never}
      formatTime={() => '8:00'}
      projectName={null}
      canOpenProject={false}
      onPress={noop}
      onToggleRead={noop}
      onMenu={noop}
      onOpenProject={noop}
    />,
  );
  expect(screen.queryByText(title)).toBeNull();
  expect(screen.getByText(/^Karan moved x{59}… to Done$/)).toBeTruthy();
  // Large text: the time is in front of the project, not beside the sentence.
  const place = screen.getByText(scale === 2 ? /^Now · y{300}$/ : /^y{300}$/);
  expect(place.props.numberOfLines).toBe(scale);
  expect(screen.queryAllByText('Now')).toHaveLength(scale === 2 ? 0 : 1);
  mockFontScale = 1;
  expect(screen.getByLabelText(new RegExp(`Karan moved ${title} to Done`))).toBeTruthy();
});
