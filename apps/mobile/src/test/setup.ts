/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
/* Jest setup: mocks for native modules used across the app. */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
// Phone language for every test: English (UK), so dates read "Sat 5 Dec" and numbers "1,234.5"
// whatever the machine's settings. A test can still override with its own jest.mock.
jest.mock('expo-localization', () => ({
  ...jest.requireActual('expo-localization'),
  getLocales: () => [
    {
      languageTag: 'en-GB',
      languageCode: 'en',
      languageScriptCode: 'Latn',
      regionCode: 'GB',
      languageRegionCode: 'GB',
      currencyCode: 'GBP',
      currencySymbol: '£',
      languageCurrencyCode: 'GBP',
      languageCurrencySymbol: '£',
      decimalSeparator: '.',
      digitGroupingSeparator: ',',
      textDirection: 'ltr',
      measurementSystem: 'metric',
      temperatureUnit: 'celsius',
    },
  ],
}));
