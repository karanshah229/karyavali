/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { InboxType } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { useAuthStore } from '@/stores/auth';

import { InboxScreen } from './inbox-screen';
import * as inboxData from '../data/inbox';
import { useInboxUi } from '../stores/inbox-ui';

import type { InboxDoc } from '../domain/inbox-view';

const mockPush = jest.fn();
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/components/navigation/profile-button', () => ({ ProfileButton: () => null }));
jest.mock('@/data/queries', () => ({
  useAllProjects: () => ({
    data: [{ id: 'p1', name: 'Home setup', color: 'brand', memberIds: ['me'] }],
    loading: false,
    error: null,
  }),
}));
jest.mock('@/features/notifications/data/prefs', () => ({
  usePrefs: () => ({
    prefs: { dismissedCards: {}, push: {}, reminderLead: 'at_time', timeZone: 'UTC', stored: true },
    loading: false,
  }),
  saveDismissedCard: jest.fn(),
  deviceClock: () => ({ timeZone: 'UTC', uses24h: false }),
}));
jest.mock('@/features/notifications/data/push', () => ({ askPermission: jest.fn() }));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    get: (id: string) => ({
      personId: id,
      name: id === 'k' ? 'Karan' : id,
      avatarUrl: null,
      dormant: false,
      phoneE164: null,
    }),
    nameOf: (id: string) => (id === 'k' ? 'Karan' : id),
  }),
}));
jest.mock('../data/inbox', () => ({
  useInbox: jest.fn(),
  useUnreadInbox: jest.fn(),
  setRead: jest.fn(),
  markAllRead: jest.fn(),
}));

const m = inboxData as jest.Mocked<typeof inboxData>;
const at = (ms: number) => ({ toMillis: () => ms });

function row(id: string, type: InboxType, read = false): InboxDoc {
  return {
    id,
    type,
    types: [type],
    count: 1,
    mergeable: false,
    projectId: 'p1',
    taskId: 't1',
    commentId: null,
    actorIds: ['k'],
    excerpt: null,
    groupKey: `g-${id}`,
    meta: { taskTitle: 'Buy router', projectName: 'Home setup' },
    last: { type, actorId: 'k', meta: {} },
    createdAt: at(Date.now() - 60_000),
    firstAt: at(Date.now() - 60_000),
    readAt: read ? at(Date.now()) : null,
    pending: false,
  };
}

async function setup(rows: InboxDoc[]) {
  m.useInbox.mockReturnValue({ data: rows, loading: false, error: null, hasMore: false });
  const unread = rows.filter((r) => r.readAt == null);
  m.useUnreadInbox.mockReturnValue({ data: unread, loading: false, error: null });
  return render(<InboxScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useInboxUi.setState({ filter: 'all' });
  useNotifyLocal.setState({ permission: 'granted', primingShown: { inbox: true }, priming: null });
});

describe('InboxScreen (I1)', () => {
  it('shows rows with the sentence, unread dot and day section', async () => {
    await setup([row('a', 'assigned'), row('b', 'commented', true)]);
    expect(screen.getByTestId(TestIds.inbox.row('g-a'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.rowUnread('g-a'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.inbox.rowUnread('g-b'))).toBeNull();
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.end)).toBeTruthy();
    expect(
      screen.getByLabelText('Unread. Karan assigned you Buy router. Home setup. 1 minute ago.'),
    ).toBeTruthy();
  });

  it('marks read and opens the task on tap', async () => {
    await setup([row('a', 'assigned')]);
    await fireEvent.press(screen.getByTestId(TestIds.inbox.row('g-a')));
    expect(m.setRead).toHaveBeenCalledWith('a', true);
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ params: { projectId: 'p1', taskId: 't1' } }),
    );
  });

  it('marks everything read from the ⋯ menu', async () => {
    await setup([row('a', 'assigned'), row('b', 'mentioned')]);
    await fireEvent.press(screen.getByTestId(TestIds.inbox.more));
    await fireEvent.press(screen.getByTestId(TestIds.inbox.markAllRead));
    expect(m.markAllRead).toHaveBeenCalledWith(['a', 'b']);
  });

  it('hides ⋯ when nothing is unread and shows the empty states', async () => {
    await setup([]);
    expect(screen.queryByTestId(TestIds.inbox.more)).toBeNull();
    expect(screen.getByText("You're all caught up")).toBeTruthy();
    useInboxUi.setState({ filter: 'mentions' });
    await setup([]);
    expect(screen.getByText('No mentions yet')).toBeTruthy();
  });

  it('shows the notifications-off row when permission is off', async () => {
    useNotifyLocal.setState({ permission: 'denied' });
    await setup([row('a', 'assigned')]);
    expect(screen.getByTestId(TestIds.inbox.notificationsOff)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.inbox.notificationsDismiss));
    expect(screen.queryByTestId(TestIds.inbox.notificationsOff)).toBeNull();
  });

  it('asks for priming the first time an item arrives', async () => {
    useNotifyLocal.setState({ permission: 'undetermined', primingShown: {} });
    await setup([row('a', 'assigned')]);
    expect(useNotifyLocal.getState().priming).toEqual({ reason: 'inbox', name: null });
  });
});
