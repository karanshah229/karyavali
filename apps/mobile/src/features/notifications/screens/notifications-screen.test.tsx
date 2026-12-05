/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { NotificationsScreen } from './notifications-screen';
import * as prefsData from '../data/prefs';
import { useNotifyLocal } from '../stores/notify-local';

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
  useFocusEffect: () => undefined,
}));
jest.mock('../data/push', () => ({ readPermission: jest.fn(), askPermission: jest.fn() }));
jest.mock('../data/prefs', () => ({
  usePrefs: jest.fn(),
  savePushPref: jest.fn(),
  saveReminderLead: jest.fn(),
  deviceClock: () => ({ timeZone: 'UTC', uses24h: false }),
}));

const m = prefsData as jest.Mocked<typeof prefsData>;
const PUSH = { assignments: true, mentions: true, comments: true, status: true, reminders: true };

async function setup(push = PUSH) {
  m.usePrefs.mockReturnValue({
    prefs: { push, reminderLead: 'at_time', timeZone: 'UTC', dismissedCards: {}, stored: true },
    loading: false,
  });
  return render(<NotificationsScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  useNotifyLocal.setState({ permission: 'granted', priming: null });
});

describe('NotificationsScreen (P7)', () => {
  it('saves a switch at once', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId(TestIds.notifications.toggle('comments')));
    expect(m.savePushPref).toHaveBeenCalledWith('comments', false);
  });

  it('picks the reminder lead time and shows the 12 h footnote', async () => {
    await setup();
    expect(screen.getByText(/reminded at 9:00 AM on the due date/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.notifications.remindMe));
    await fireEvent.press(screen.getByTestId(TestIds.notifications.remind('1d')));
    expect(m.saveReminderLead).toHaveBeenCalledWith('1d');
  });

  it('hides reminders when the switch is off', async () => {
    await setup({ ...PUSH, reminders: false });
    expect(screen.queryByTestId(TestIds.notifications.remindMe)).toBeNull();
  });

  it('shows the permission card when never asked or denied', async () => {
    await setup();
    expect(screen.queryByTestId(TestIds.notifications.permissionCard)).toBeNull();
    await act(() => useNotifyLocal.setState({ permission: 'undetermined' }));
    await setup();
    await fireEvent.press(screen.getByTestId(TestIds.notifications.turnOn));
    expect(useNotifyLocal.getState().priming).toEqual({ reason: 'inbox', name: null });
    await act(() => useNotifyLocal.setState({ permission: 'denied' }));
    await setup();
    expect(screen.getByTestId(TestIds.notifications.openSettings)).toBeTruthy();
  });
});
