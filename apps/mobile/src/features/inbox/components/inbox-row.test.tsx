import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { InboxRow } from './inbox-row';

import type { InboxDoc } from '../domain/inbox-view';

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
      project={null}
      canOpenProject={false}
      onPress={noop}
      onToggleRead={noop}
      onLongPress={noop}
      onOpenProject={noop}
    />,
  );
  for (const line of item.excerpt?.split('\n') ?? [])
    expect(screen.getByText(line, { includeHiddenElements: true }).props.numberOfLines).toBe(2);
});
