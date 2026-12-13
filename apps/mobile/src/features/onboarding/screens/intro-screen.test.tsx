/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useLocaleStore } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { INTRO_CARDS, IntroScreen } from './intro-screen';
import { LanguageScreen } from './language-screen';
import { useIntroStore } from '../stores/intro';

const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() };

jest.mock('expo-router', () => ({
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
}));
jest.mock('@/lib/firebase/callables', () => ({ updateProfile: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'p1' });
  useIntroStore.setState({ pendingFor: 'p1', seen: [] });
  useLocaleStore.setState({ locale: 'en', chosen: false, unsynced: false });
});

describe('IntroScreen (O6)', () => {
  it('starts on the language card with English selected', async () => {
    await render(<IntroScreen />);
    expect(screen.getByText('Choose your language')).toBeTruthy();
    expect(
      screen.getByTestId(TestIds.intro.languageOption('en')).props.accessibilityState,
    ).toMatchObject({ checked: true });
    expect(screen.getByText('हिन्दी')).toBeTruthy();
    expect(screen.getByText('Français')).toBeTruthy();
    expect(screen.getByText('Deutsch')).toBeTruthy();
    expect(screen.getByTestId(TestIds.intro.dots).props.accessibilityLabel).toBe('Card 1 of 6');
  });

  it('picking a language applies and stores it', async () => {
    await render(<IntroScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.intro.languageOption('hi')));
    expect(useLocaleStore.getState()).toMatchObject({ locale: 'hi', chosen: true });
    expect(
      screen.getByTestId(TestIds.intro.languageOption('hi')).props.accessibilityState,
    ).toMatchObject({ checked: true });
  });

  it('Next walks the cards; the last one has Get started, which finishes for good', async () => {
    await render(<IntroScreen />);
    for (let i = 1; i < INTRO_CARDS.length; i++) {
      await fireEvent.press(screen.getByTestId(TestIds.intro.next));
      expect(screen.getByTestId(TestIds.intro.dots).props.accessibilityLabel).toBe(
        `Card ${i + 1} of ${INTRO_CARDS.length}`,
      );
    }
    expect(screen.queryByTestId(TestIds.intro.next)).toBeNull();
    expect(screen.queryByTestId(TestIds.intro.skip)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.intro.getStarted));
    expect(useIntroStore.getState()).toMatchObject({ pendingFor: null, seen: ['p1'] });
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('Skip finishes at once with a labelled button', async () => {
    await render(<IntroScreen />);
    const skip = screen.getByTestId(TestIds.intro.skip);
    expect(skip.props.accessibilityLabel).toBe('Skip the intro');
    await fireEvent.press(skip);
    expect(useIntroStore.getState()).toMatchObject({ pendingFor: null, seen: ['p1'] });
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('only the card in view is exposed to screen readers', async () => {
    await render(<IntroScreen />);
    expect(screen.getByTestId(TestIds.intro.card(0))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.intro.card(1))).toBeNull();
    expect(
      screen.getByTestId(TestIds.intro.card(1), { includeHiddenElements: true }).props
        .importantForAccessibility,
    ).toBe('no-hide-descendants');
    await fireEvent.press(screen.getByTestId(TestIds.intro.next));
    expect(screen.getByTestId(TestIds.intro.card(1))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.intro.card(0))).toBeNull();
  });

  it('opens the shell when there is nothing to go back to', async () => {
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await render(<IntroScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.intro.skip));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});

describe('LanguageScreen (P14)', () => {
  it('changes the language any time', async () => {
    await render(<LanguageScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.intro.languageOption('de')));
    expect(useLocaleStore.getState().locale).toBe('de');
  });
});
