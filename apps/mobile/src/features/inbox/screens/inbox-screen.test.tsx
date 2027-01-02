/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import type { InboxType } from '@karyavali/shared';

import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { useMyTasksOptions } from '@/features/my-tasks/stores/my-tasks-options';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import * as taskActions from '@/features/tasks/data/task-actions';
import { useAuthStore } from '@/stores/auth';

import { InboxScreen } from './inbox-screen';
import * as inboxData from '../data/inbox';
import { useInboxUi } from '../stores/inbox-ui';

import type { InboxDoc } from '../domain/inbox-view';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
/** Coming back to the Inbox. */
let mockFocus = () => {};
const mockNone: object[] = [];
/** Tasks that wait for my approval. */
let mockWaiting: object[] = [];
let mockProject: object = {};
/** The server has said which tasks wait for me. */
let mockAnswered = true;
const mockRefresh = jest.fn();
let mockOnline = true;
// Usual text size (jest's own default is 200%).
let mockWidth = 390;
const mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 800, scale: 2, fontScale: mockFontScale }),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  useAnimatedStyle: () => ({}),
}));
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
  router: { navigate: (...args: unknown[]) => mockNavigate(...args) },
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
    require('react').useEffect(effect, [effect]);
  },
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/data/refresh', () => ({ refreshFromServer: (pid: string) => mockRefresh(pid) }));
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('@/hooks/use-network', () => ({
  useIsOnline: () => mockOnline,
  isOnlineNow: async () => mockOnline,
}));
jest.mock('@/data/queries', () => ({
  useAllProjects: () => ({
    data: [mockProject],
    loading: false,
    error: null,
  }),
  useTasksWaitingForMe: (enabled: boolean) => ({
    data: enabled ? mockWaiting : mockNone,
    answered: mockAnswered,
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
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/features/tasks/data/task-actions', () => ({
  applyCircleIntent: jest.fn(),
  sendBack: jest.fn(),
}));
jest.mock('@/features/tasks/components/attachments/use-attachment-picker', () => ({
  useAttachmentPicker: () => ({ element: null }),
}));
jest.mock('../data/inbox', () => ({
  useInbox: jest.fn(),
  useUnreadInbox: jest.fn(),
  setRead: jest.fn(),
  markRead: jest.fn(),
}));

const m = inboxData as jest.Mocked<typeof inboxData>;
const at = (ms: number) => ({ toMillis: () => ms });
/** One time for all rows, so that they keep the order they are given in. */
const START = Date.now();

/** About a task of its own, so that it is a row of its own. */
function row(id: string, type: InboxType, read = false): InboxDoc {
  return {
    id,
    type,
    types: [type],
    count: 1,
    mergeable: false,
    projectId: 'p1',
    taskId: `t-${id}`,
    commentId: null,
    actorIds: ['k'],
    excerpt: null,
    groupKey: `g-${id}`,
    meta: { taskTitle: 'Buy router', projectName: 'Home setup' },
    last: { type, actorId: 'k', meta: {} },
    createdAt: at(START - 60_000),
    firstAt: at(START - 60_000),
    readAt: read ? at(Date.now()) : null,
    pending: false,
  };
}

type State = ReturnType<typeof inboxData.useInbox>;

/** What the two listeners have. `unread` can hold more than the loaded rows. */
function answer(rows: InboxDoc[], state: Partial<State> = {}, older: InboxDoc[] = []) {
  m.useInbox.mockReturnValue({
    data: rows,
    loading: false,
    error: null,
    answered: true,
    hasMore: false,
    ...state,
  });
  const unread = [...rows, ...older].filter((r) => r.readAt == null);
  m.useUnreadInbox.mockReturnValue({
    data: unread,
    loading: state.loading ?? false,
    error: null,
    answered: state.answered ?? true,
  });
}

async function setup(...args: Parameters<typeof answer>) {
  answer(...args);
  return render(<InboxScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  mockWidth = 390;
  mockWaiting = mockNone;
  mockAnswered = true;
  mockProject = { id: 'p1', name: 'Home setup', color: 'brand', memberIds: ['me'] };
  mockRefresh.mockResolvedValue(undefined);
  useAuthStore.setState({ pid: 'me' });
  useInboxUi.setState({ filter: 'all' });
  useNotifyLocal.setState({ permission: 'granted', primingShown: { inbox: true }, priming: null });
});

describe('InboxScreen (I1)', () => {
  it('shows rows with the sentence and unread dot, in "For you" and by day', async () => {
    await setup([row('a', 'assigned'), row('b', 'commented', true)]);
    expect(screen.getByTestId(TestIds.inbox.row('g-a'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.rowUnread('g-a'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.inbox.rowUnread('g-b'))).toBeNull();
    expect(screen.getByLabelText('For you · 1').props.role).toBe('heading');
    expect(screen.getByLabelText('Today').props.role).toBe('heading');
    expect(screen.getByTestId(TestIds.inbox.end)).toBeTruthy();
    expect(
      screen.getByLabelText('Unread. Buy router. Karan assigned you. Home setup. 1 minute ago.'),
    ).toBeTruthy();
  });

  it('marks read and opens the task on tap', async () => {
    await setup([row('a', 'assigned')]);
    await fireEvent.press(screen.getByTestId(TestIds.inbox.row('g-a')));
    expect(m.markRead).toHaveBeenCalledWith(['a']);
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ params: { projectId: 'p1', taskId: 't-a' } }),
    );
  });

  const about = (id: string, type: InboxType, read = false) => ({
    ...row(id, type, read),
    taskId: 't1',
  });

  it('one row per task: opening it marks all of it as read (KD-104)', async () => {
    await setup([
      about('a', 'nudged'),
      row('b', 'assigned'),
      about('c', 'mentioned'),
      about('d', 'assigned', true),
    ]);
    // What was read before is not part of the row in "For you": it has its own in its day.
    expect(screen.getAllByText('Buy router')).toHaveLength(3);
    expect(screen.queryByTestId(TestIds.inbox.row('g-c'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.inbox.row('g-a')));
    expect(m.markRead).toHaveBeenCalledWith(['a', 'c']);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('the row action marks all of it as read, and its newest as unread', async () => {
    const toggle = async () =>
      fireEvent(screen.getByTestId(TestIds.inbox.row('g-a')), 'accessibilityAction', {
        nativeEvent: { actionName: 'toggleRead' },
      });
    // Waiting for me or not, the newest names the row.
    await setup([
      about('a', 'commented'),
      { ...about('c', 'mentioned'), createdAt: at(START - 120_000) },
    ]);
    expect(screen.getByTestId(TestIds.inbox.rowUnread('g-a'))).toBeTruthy();
    await toggle();
    expect(m.markRead).toHaveBeenCalledWith(['a', 'c']);
    await screen.unmount();
    await setup([about('a', 'nudged', true), about('c', 'mentioned', true)]);
    await toggle();
    expect(m.setRead).toHaveBeenCalledWith('a', false);
    expect(m.markRead).toHaveBeenCalledTimes(1);
  });

  it('marks everything read from the ⋯ menu', async () => {
    await setup([row('a', 'assigned'), row('b', 'mentioned')]);
    await fireEvent.press(screen.getByTestId(TestIds.inbox.more));
    await fireEvent.press(screen.getByTestId(TestIds.inbox.markAllRead));
    expect(m.markRead).toHaveBeenCalledWith(['a', 'b']);
  });

  it('always has ⋯: nothing to mark when all is read, and the notification settings', async () => {
    await setup([row('a', 'assigned', true)]);
    await fireEvent.press(screen.getByTestId(TestIds.inbox.more));
    const readAll = screen.getByTestId(TestIds.inbox.markAllRead);
    expect(readAll.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(readAll);
    expect(m.markRead).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.inbox.settings));
    expect(mockPush).toHaveBeenCalledWith('/profile/notifications');
  });

  it('from 600 wide "Mark all as read" is also a button, when there are rows', async () => {
    const button = () => screen.queryByTestId(TestIds.inbox.markAllReadButton);
    await setup([row('a', 'assigned')]);
    expect(button()).toBeNull();
    mockWidth = 700;
    await setup([row('a', 'assigned')]);
    await fireEvent.press(button()!);
    expect(m.markRead).toHaveBeenCalledWith(['a']);
    await setup([]);
    expect(button()).toBeNull();
  });

  it('asks the chosen filter, and says when it has nothing', async () => {
    await setup([]);
    expect(m.useInbox).toHaveBeenLastCalledWith('all', 1);
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.more)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.inbox.filter('mentions')));
    expect(m.useInbox).toHaveBeenLastCalledWith('mentions', 1);
    expect(screen.getByText('No mentions yet')).toBeTruthy();
    expect(screen.queryByTestId(TestIds.inbox.end)).toBeNull();
  });

  describe('"For you" (KD-104)', () => {
    const title = () => screen.queryByText(/^For you/)?.props.children ?? null;
    const top = (id: string) =>
      within(screen.getByTestId(TestIds.inbox.screen)).queryByTestId(TestIds.inbox.row(`g-${id}`));

    it('a row that was read keeps its place until I come back to the Inbox', async () => {
      await setup([row('a', 'nudged')]);
      expect(title()).toBe('For you · 1');
      answer([row('a', 'nudged', true)]);
      await screen.rerender(<InboxScreen />);
      expect(title()).toBe('For you · 1');
      expect(screen.queryByTestId(TestIds.inbox.rowUnread('g-a'))).toBeNull();
      await act(async () => mockFocus());
      expect(title()).toBeNull();
      expect(screen.getByText('Today')).toBeTruthy();
      expect(top('a')).toBeTruthy();
    });

    it('"Mark all as read" empties it at once, except for what waits for my approval', async () => {
      mockWaiting = [
        {
          id: 't-b',
          projectId: 'p1',
          statusCategory: 'open',
          assigneeIds: ['k'],
          completion: { mode: 'any', doneBy: { k: at(1) } },
          approver: 'me',
        },
      ];
      await setup([row('a', 'nudged'), row('b', 'approval_asked')]);
      expect(title()).toBe('For you · 2');
      await fireEvent.press(screen.getByTestId(TestIds.inbox.more));
      await fireEvent.press(screen.getByTestId(TestIds.inbox.markAllRead));
      expect(m.markRead).toHaveBeenCalledWith(['a', 'b']);
      answer([row('a', 'nudged', true), row('b', 'approval_asked', true)]);
      await screen.rerender(<InboxScreen />);
      expect(title()).toBe('For you · 1');
      await act(async () => mockFocus());
      expect(title()).toBe('For you · 1');
      expect(screen.queryByTestId(TestIds.inbox.moreApprovals)).toBeNull();
      // Decided: it is news now.
      mockWaiting = mockNone;
      await screen.rerender(<InboxScreen />);
      expect(title()).toBeNull();
    });

    it('tasks without a row lead to My Tasks, also when there is no row at all', async () => {
      const waits = (id: string) => ({
        id,
        projectId: 'p1',
        statusCategory: 'open',
        assigneeIds: ['k'],
        completion: { mode: 'any', doneBy: { k: at(1) } },
        approver: 'me',
      });
      mockWaiting = [waits('t-x'), waits('t-y')];
      await setup([]);
      expect(title()).toBe('For you · 2');
      expect(screen.getByText('2 tasks wait for your approval')).toBeTruthy();
      expect(screen.queryByText('Nothing here yet')).toBeNull();
      await setup([row('x', 'approval_asked')]);
      await fireEvent.press(screen.getByText('1 more waits for your approval'));
      expect(mockNavigate).toHaveBeenCalled();
      expect(useMyTasksOptions.getState().show).toBe('to_approve');
    });

    it('shows five rows, then the rest on request; nothing waits for the next page', async () => {
      const comments = Array.from({ length: 50 }, (_, i) => row(`c${i}`, 'commented'));
      const older = Array.from({ length: 7 }, (_, i) => row(`n${i}`, 'nudged'));
      await setup(comments, { hasMore: true }, older);
      expect(title()).toBe('For you · 7');
      expect(top('n4')).toBeTruthy();
      expect(top('n5')).toBeNull();
      await fireEvent.press(screen.getByText('Show 2 more'));
      expect(top('n6')).toBeTruthy();
      expect(screen.queryByTestId(TestIds.inbox.showMore)).toBeNull();
    });
  });

  describe('Approve and Send back (KD-104 slice 4)', () => {
    /** Finished by Karan, and I approve it. */
    const waits = (id: string, over = {}) => ({
      id,
      projectId: 'p1',
      title: 'Buy router',
      statusCategory: 'open',
      assigneeIds: ['k'],
      completion: { mode: 'any', doneBy: { k: at(1) } },
      approver: 'me',
      ...over,
    });
    const approve = (id: string) => screen.queryByTestId(TestIds.inbox.approve(`g-${id}`));
    const sendBack = (id: string) => screen.queryByTestId(TestIds.inbox.sendBack(`g-${id}`));
    const title = () => screen.queryByText(/^For you/)?.props.children ?? null;
    let now = START;
    beforeEach(() => {
      now += 60_000;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
    });
    afterEach(() => jest.restoreAllMocks());

    it('approve: written as on the task page; the row is read and leaves, nothing opens', async () => {
      mockWaiting = [waits('t-a'), waits('t-b')];
      await setup([row('a', 'approval_asked'), row('b', 'approval_asked'), row('c', 'nudged')]);
      expect(approve('c')).toBeNull();
      await fireEvent.press(approve('a')!);
      expect(taskActions.applyCircleIntent).toHaveBeenCalledTimes(1);
      expect(taskActions.applyCircleIntent).toHaveBeenCalledWith(
        mockProject,
        mockWaiting[0],
        { kind: 'approve' },
        undefined,
        undefined,
      );
      expect(m.markRead).toHaveBeenCalledWith(['a']);
      expect(mockPush).not.toHaveBeenCalled();
      // A double tap: the next row is under the finger now.
      await fireEvent.press(approve('b')!);
      expect(taskActions.applyCircleIntent).toHaveBeenCalledTimes(1);
      mockWaiting = [mockWaiting[1]!];
      answer([row('a', 'approval_asked', true), row('b', 'approval_asked'), row('c', 'nudged')]);
      await screen.rerender(<InboxScreen />);
      expect(title()).toBe('For you · 2');
      expect(approve('a')).toBeNull();
      expect(screen.getByTestId(TestIds.inbox.row('g-a'))).toBeTruthy();
      now += 1000;
      await fireEvent.press(approve('b')!);
      expect(taskActions.applyCircleIntent).toHaveBeenCalledTimes(2);
    });

    it('send back: asks what still needs doing, then writes it', async () => {
      mockWaiting = [waits('t-a')];
      await setup([row('a', 'approval_asked')]);
      await fireEvent.press(sendBack('a')!);
      expect(m.markRead).not.toHaveBeenCalled();
      await fireEvent.changeText(screen.getByTestId(TestIds.approval.reason), 'Wipe the shelf');
      await fireEvent.press(screen.getByTestId(TestIds.approval.reasonConfirm));
      expect(taskActions.sendBack).toHaveBeenCalledWith(mockWaiting[0], 'Wipe the shelf');
      expect(m.markRead).toHaveBeenCalledWith(['a']);
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('decided by somebody else while the reason is typed: says so, writes nothing', async () => {
      mockWaiting = [waits('t-a')];
      await setup([row('a', 'approval_asked')]);
      await fireEvent.press(sendBack('a')!);
      mockWaiting = [waits('t-a', { statusCategory: 'done' })];
      await screen.rerender(<InboxScreen />);
      // Still unread, so still there; but there is nothing to decide.
      expect(title()).toBe('For you · 1');
      expect(approve('a')).toBeNull();
      await fireEvent.press(screen.getByTestId(TestIds.approval.reasonConfirm));
      expect(taskActions.sendBack).not.toHaveBeenCalled();
      expect(m.markRead).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith('This is no longer waiting for your approval.');
    });

    it('read before the app knew that it waits: it comes back with its buttons', async () => {
      await setup([row('a', 'approval_asked')]);
      await fireEvent.press(screen.getByTestId(TestIds.inbox.more));
      await fireEvent.press(screen.getByTestId(TestIds.inbox.markAllRead));
      answer([row('a', 'approval_asked', true)]);
      await screen.rerender(<InboxScreen />);
      expect(title()).toBeNull();
      mockWaiting = [waits('t-a')];
      await screen.rerender(<InboxScreen />);
      expect(title()).toBe('For you · 1');
      expect(approve('a')).toBeTruthy();
      expect(screen.getByText('Karan finished this. Approve?')).toBeTruthy();
    });

    it('a decided request does not ask any more, once the app knows', async () => {
      const ASKS = 'Karan finished this. Approve?';
      mockWaiting = [waits('t-a')];
      await setup([row('a', 'approval_asked')]);
      expect(screen.getByText(ASKS)).toBeTruthy();
      mockWaiting = mockNone;
      await screen.rerender(<InboxScreen />);
      expect(screen.queryByText(ASKS)).toBeNull();
      expect(screen.getByText('Karan finished this')).toBeTruthy();
      expect(screen.getByLabelText(/Karan finished this\. Home setup/)).toBeTruthy();
      // Without an answer of the server the task may still wait.
      mockAnswered = false;
      await screen.rerender(<InboxScreen />);
      expect(screen.getByText(ASKS)).toBeTruthy();
      // Decided on this device, before any answer.
      mockWaiting = [waits('t-a', { statusCategory: 'done' })];
      await screen.rerender(<InboxScreen />);
      expect(screen.queryByText(ASKS)).toBeNull();
    });

    it('a blocked task asks first, as on the task page; Cancel changes nothing', async () => {
      mockWaiting = [waits('t-a', { openBlockerCount: 1, openBlockerIds: ['x'] })];
      await setup([row('a', 'approval_asked')]);
      await fireEvent.press(approve('a')!);
      expect(taskActions.applyCircleIntent).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId(TestIds.completeBlocked.cancel));
      expect(m.markRead).not.toHaveBeenCalled();
      now += 1000;
      await fireEvent.press(approve('a')!);
      await fireEvent.press(screen.getByTestId(TestIds.completeBlocked.confirm));
      expect(taskActions.applyCircleIntent).toHaveBeenCalledTimes(1);
      expect(m.markRead).toHaveBeenCalledWith(['a']);
    });

    it('needs a photo: no buttons until it has arrived, then no question about it', async () => {
      const photo = {
        needsPhoto: true,
        completion: { mode: 'any', doneBy: {}, photos: { k: 'x' } },
      };
      mockWaiting = [waits('t-a', photo)];
      await setup([row('a', 'approval_asked')]);
      expect(approve('a')).toBeNull();
      mockWaiting = [
        waits('t-a', { ...photo, completion: { ...photo.completion, doneBy: { k: at(1) } } }),
      ];
      await screen.rerender(<InboxScreen />);
      await fireEvent.press(approve('a')!);
      expect(taskActions.applyCircleIntent).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(TestIds.photo.sheet)).toBeNull();
    });

    it('a merged row has them once, and deciding reads all of it', async () => {
      mockWaiting = [waits('t1')];
      const news = { ...about('a', 'commented'), createdAt: at(START) };
      await setup([news, about('b', 'mentioned'), about('c', 'approval_asked')]);
      expect(screen.getAllByText('Approve')).toHaveLength(1);
      await fireEvent.press(approve('a')!);
      expect(m.markRead).toHaveBeenCalledWith(['a', 'b', 'c']);
    });

    it('not for somebody else’s decision, an archived task, several tasks or other kinds', async () => {
      mockWaiting = [
        waits('t-a', { approver: 'k' }),
        waits('t-b', { archived: true }),
        waits('t-c'),
        waits('t-d'),
      ];
      const several = row('d', 'approval_asked_tasks');
      await setup([
        row('a', 'approval_asked'),
        row('b', 'approval_asked'),
        row('c', 'mentioned'),
        { ...several, taskId: null, meta: { taskCount: 2 } },
      ]);
      expect(title()).toBe('For you · 4');
      expect(screen.queryByText('Approve')).toBeNull();
    });

    it('also under Unread; never under Mentions', async () => {
      mockWaiting = [waits('t-a')];
      useInboxUi.setState({ filter: 'unread' });
      await setup([row('a', 'approval_asked'), row('b', 'mentioned')]);
      expect(approve('a')).toBeTruthy();
      await fireEvent.press(screen.getByTestId(TestIds.inbox.filter('mentions')));
      expect(screen.queryByText('Approve')).toBeNull();
    });
  });

  describe('Unread (KD-104)', () => {
    beforeEach(() => useInboxUi.setState({ filter: 'unread' }));

    it('only what is unread, also what is not loaded under All', async () => {
      await setup([row('a', 'commented'), row('b', 'commented', true)], { hasMore: true }, [
        row('c', 'commented'),
      ]);
      expect(screen.getByTestId(TestIds.inbox.row('g-a'))).toBeTruthy();
      expect(screen.queryByTestId(TestIds.inbox.row('g-b'))).toBeNull();
      expect(screen.getByTestId(TestIds.inbox.row('g-c'))).toBeTruthy();
      expect(screen.getByTestId(TestIds.inbox.end)).toBeTruthy();
    });

    it('all read: says so, and "Show all" goes to All', async () => {
      await setup([row('b', 'commented', true)]);
      expect(screen.getByText("You're all caught up")).toBeTruthy();
      await fireEvent.press(screen.getByTestId(TestIds.inbox.showAll));
      expect(useInboxUi.getState().filter).toBe('all');
      expect(screen.getByTestId(TestIds.inbox.row('g-b'))).toBeTruthy();
    });
  });

  /** Nothing that says there is no news. */
  const notEmpty = () => {
    for (const text of ["You're all caught up", 'Nothing here yet', 'No mentions yet'])
      expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByTestId(TestIds.inbox.end)).toBeNull();
  };

  it('shows placeholders while loading, with the filter and ⋯ in place', async () => {
    jest.useFakeTimers();
    await setup([], { loading: true, answered: false });
    expect(screen.getByTestId(TestIds.inbox.skeleton)).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.filter('all'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.inbox.more)).toBeTruthy();
    notEmpty();
    expect(screen.queryByText('Still loading…')).toBeNull();
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(screen.getByText('Still loading…')).toBeTruthy();
    jest.useRealTimers();
  });

  it.each(['all', 'unread', 'mentions'] as const)(
    'a failed load (%s) says so, never that there is nothing; Try again asks the server',
    async (filter) => {
      jest.useFakeTimers();
      useInboxUi.setState({ filter });
      await setup([], { error: 'permission-denied', answered: false });
      expect(screen.getByText("Can't load your Inbox yet")).toBeTruthy();
      notEmpty();
      await fireEvent.press(screen.getByTestId(TestIds.inbox.retry));
      expect(mockRefresh).toHaveBeenCalledWith('me');
      expect(screen.getByTestId(TestIds.inbox.skeleton)).toBeTruthy();
      await act(async () => jest.advanceTimersByTimeAsync(1000));
      // Still nothing: the message is back.
      expect(screen.getByTestId(TestIds.inbox.cantLoad)).toBeTruthy();
      jest.useRealTimers();
    },
  );

  it('a failed load with saved rows shows those rows', async () => {
    await setup([row('a', 'assigned')], { error: 'unavailable', answered: false });
    expect(screen.getByTestId(TestIds.inbox.row('g-a'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.inbox.cantLoad)).toBeNull();
    // There may be more than what is saved here.
    notEmpty();
  });

  it('offline: the offline line and the saved rows, which can be marked as read', async () => {
    mockOnline = false;
    await setup([row('a', 'assigned')], { answered: false });
    expect(screen.getByText('Offline · Changes are saved on this phone')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.inbox.row('g-a')));
    expect(m.markRead).toHaveBeenCalledWith(['a']);
  });

  it('groups each day, and folds older daily summaries into one line', async () => {
    const summary = (id: string, daysAgo: number): InboxDoc => ({
      ...row(id, 'daily_summary'),
      projectId: null,
      taskId: null,
      actorIds: [],
      excerpt: `Overdue: Rent ${id}`,
      meta: { overdue: 1, digestTime: '08:00' },
      createdAt: at(Date.now() - 60_000 - daysAgo * 86_400_000),
    });
    await setup([summary('new', 0), summary('old', 1), summary('older', 2)]);
    expect(screen.getByText('Overdue: Rent new')).toBeTruthy();
    for (const id of ['old', 'older']) {
      expect(screen.queryByText(`Overdue: Rent ${id}`)).toBeNull();
      const line = within(screen.getByTestId(TestIds.inbox.row(`g-${id}`)));
      expect(line.getByText('Your day: 1 overdue').props.numberOfLines).toBe(1);
      // Unread in the database, but it never counts as unread, and there is no control for it.
      expect(line.queryByTestId(TestIds.inbox.rowUnread(`g-${id}`))).toBeNull();
      const { accessibilityActions } = screen.getByTestId(TestIds.inbox.row(`g-${id}`)).props;
      expect(accessibilityActions.map((a: { name: string }) => a.name)).not.toContain('toggleRead');
    }
    for (const title of ['Today', 'Yesterday'])
      expect(screen.getByLabelText(title).props.role).toBe('heading');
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
