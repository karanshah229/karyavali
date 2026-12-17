/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { requestPermission } from '@/features/contacts/data/contacts-service';
import { askPermission } from '@/features/notifications/data/push';
import { requestPriming } from '@/features/notifications/priming';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { useLocaleStore } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { LanguageScreen } from './language-screen';
import { SetupScreen } from './setup-screen';
import { EMPTY_SETUP, nextStep } from '../domain/setup';
import { useSetupStore } from '../stores/setup';

jest.mock('expo-router', () => ({
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/lib/firebase/callables', () => ({ updateProfile: jest.fn(() => Promise.resolve()) }));
jest.mock('@/features/contacts/data/contacts-service', () => ({ requestPermission: jest.fn() }));
jest.mock('@/features/notifications/data/push', () => ({ askPermission: jest.fn() }));

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const step = () => nextStep(useSetupStore.getState(), 'p1');

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(requestPermission)
    .mockResolvedValue({ status: 'granted', canAskAgain: true, limited: false });
  jest.mocked(askPermission).mockResolvedValue('granted');
  useAuthStore.setState({ pid: 'p1' });
  useSetupStore.setState({ ...EMPTY_SETUP, pendingFor: 'p1' });
  useLocaleStore.setState({ locale: 'en', chosen: false, unsynced: false });
  useNotifyLocal.setState({
    permission: 'undetermined',
    primingShown: {},
    primingSnoozedAt: null,
    priming: null,
  });
});

describe('SetupScreen: language', () => {
  it('starts with English selected, applies a pick, and goes on', async () => {
    await render(<SetupScreen step="language" />);
    expect(screen.getByText('Choose your language')).toBeTruthy();
    expect(
      screen.getByTestId(TestIds.language.option('en')).props.accessibilityState,
    ).toMatchObject({ checked: true });
    await press(TestIds.language.option('hi'));
    expect(useLocaleStore.getState()).toMatchObject({ locale: 'hi', chosen: true });
    await press(TestIds.setup.next);
    expect(step()).toBe('contacts');
  });
});

describe('SetupScreen: title', () => {
  it.each(['language', 'contacts', 'notifications'] as const)(
    'leaves room above the first line for tall marks (Hindi at 200 %%): %s',
    async (slide) => {
      useLocaleStore.setState({ locale: 'hi' });
      await render(<SetupScreen step={slide} />);
      const { className } = screen.getByTestId(TestIds.setup.title).props;
      expect(className).toContain('pt-2');
    },
  );
});

describe('SetupScreen: permissions', () => {
  beforeEach(() => useSetupStore.setState({ pendingFor: null, seen: ['p1'] }));

  it('says why before anything is asked', async () => {
    await render(<SetupScreen step="contacts" />);
    expect(screen.getByText('Find people in your contacts')).toBeTruthy();
    expect(screen.getByText(/sent to our server/)).toBeTruthy();
    expect(screen.getByText(/saved to your account/)).toBeTruthy();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('contacts: the main button asks, then moves on', async () => {
    await render(<SetupScreen step="contacts" />);
    await press(TestIds.setup.allow);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(askPermission).not.toHaveBeenCalled();
    expect(step()).toBe('notifications');
  });

  it.each([
    ['refused', () => Promise.resolve({ status: 'denied' as const })],
    ['failed', () => Promise.reject(new Error('no activity'))],
  ])('contacts: %s moves on too', async (_name, result) => {
    jest.mocked(requestPermission).mockImplementation(result as never);
    await render(<SetupScreen step="contacts" />);
    await press(TestIds.setup.allow);
    expect(step()).toBe('notifications');
  });

  it('"Not now" moves on without asking', async () => {
    await render(<SetupScreen step="contacts" />);
    await press(TestIds.setup.notNow);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(step()).toBe('notifications');
  });

  it('"Not now" still works while a prompt never answers', async () => {
    jest.mocked(askPermission).mockReturnValue(new Promise(() => undefined));
    useSetupStore.setState({ contacts: true });
    await render(<SetupScreen step="notifications" />);
    await press(TestIds.setup.allow);
    await press(TestIds.setup.allow);
    expect(askPermission).toHaveBeenCalledTimes(1);
    expect(step()).toBe('notifications');
    await press(TestIds.setup.notNow);
    expect(step()).toBeNull();
  });

  it('notifications: no automatic card right after the slide, but it can come later', async () => {
    useSetupStore.setState({ contacts: true });
    await render(<SetupScreen step="notifications" />);
    await press(TestIds.setup.notNow);
    expect(askPermission).not.toHaveBeenCalled();
    requestPriming('inbox');
    expect(useNotifyLocal.getState().priming).toBeNull();
    useNotifyLocal.setState({ primingSnoozedAt: Date.now() - 25 * 60 * 60 * 1000 });
    requestPriming('inbox');
    expect(useNotifyLocal.getState().priming).toEqual({ reason: 'inbox', name: null });
  });
});

describe('LanguageScreen (P14)', () => {
  it('changes the language any time', async () => {
    await render(<LanguageScreen />);
    await press(TestIds.language.option('de'));
    expect(useLocaleStore.getState().locale).toBe('de');
  });
});
