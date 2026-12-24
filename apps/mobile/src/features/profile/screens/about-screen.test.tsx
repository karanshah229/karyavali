import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useLocaleStore } from '@/i18n';

import { AboutScreen, updateLabel } from './about-screen';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.7.0',
  nativeBuildVersion: '14',
}));
// What a release build reports after it applied a downloaded update; tests change it per case
// (an ES module object, so the screen reads the current values).
jest.mock('expo-updates', () => ({
  __esModule: true,
  isEnabled: true,
  isEmbeddedLaunch: false,
  createdAt: null,
}));
const mockUpdates = jest.requireMock('expo-updates') as {
  isEnabled: boolean;
  isEmbeddedLaunch: boolean;
  createdAt: Date | null;
};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 412, height: 915, scale: 2.625, fontScale: 1 })),
}));
const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

// 24 Dec 2026, 14:05 local time.
const UPDATE = new Date(2026, 11, 24, 14, 5);

afterEach(() => setLocale('en'));

beforeEach(() => {
  setLocale('en');
  Object.assign(mockUpdates, { isEnabled: true, isEmbeddedLaunch: false, createdAt: UPDATE });
  useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale: 1 });
});

describe('updateLabel (KD-43 follow-up)', () => {
  it('a downloaded update: its date and time in the app language', () => {
    expect(updateLabel(mockUpdates, 'android')).toMatch(/^Update from 24 Dec 2026, /);
    setLocale('de');
    expect(updateLabel(mockUpdates, 'android')).toMatch(/^Update vom 24\. Dez\. 2026, 14:05$/);
    setLocale('fr');
    expect(updateLabel(mockUpdates, 'android')).toMatch(/^Mise à jour du 24 déc\. 2026, 14:05$/);
    setLocale('hi');
    expect(updateLabel(mockUpdates, 'android')).toMatch(/ का अपडेट$/);
  });

  it('nothing for the bundle the build came with, in development and on the web', () => {
    expect(updateLabel({ ...mockUpdates, isEmbeddedLaunch: true }, 'android')).toBeNull();
    // Development: updates are off and there is no date.
    expect(
      updateLabel({ ...mockUpdates, isEnabled: false, createdAt: null }, 'android'),
    ).toBeNull();
    expect(updateLabel({ ...mockUpdates, createdAt: null }, 'android')).toBeNull();
    // expo-updates on the web: enabled, not embedded, no date; hidden either way.
    expect(updateLabel(mockUpdates, 'web')).toBeNull();
  });
});

describe('AboutScreen', () => {
  it('shows the running update under the version, read as one line', async () => {
    await render(<AboutScreen />);
    expect(screen.getByTestId(TestIds.about.version)).toHaveTextContent('Version 0.7.0 (14)');
    const row = screen.getByTestId(TestIds.about.update);
    expect(row.props.accessibilityLabel).toMatch(/^Update from 24 Dec 2026, /);
    // Selectable, so it can be copied.
    expect(screen.getByText(/^Update from 24 Dec 2026/).props.selectable).toBe(true);
  });

  it('wraps at 200% text instead of cutting the line', async () => {
    useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale: 2 });
    await render(<AboutScreen />);
    const text = screen.getByText(/^Update from 24 Dec 2026/);
    expect(text.props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(TestIds.about.update)).toHaveTextContent(/24 Dec 2026/);
  });

  it('has no Update line on the embedded bundle', async () => {
    mockUpdates.isEmbeddedLaunch = true;
    await render(<AboutScreen />);
    expect(screen.getByTestId(TestIds.about.version)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.about.update)).toBeNull();
  });
});
