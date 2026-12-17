import { useLocaleStore } from '@/i18n';

import { OS } from './strings';

jest.mock('expo-localization', () => ({ getLocales: () => [] }));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

describe('onboarding strings (D16)', () => {
  it.each([
    ['en', 'Next'],
    ['hi', 'आगे'],
    ['fr', 'Suivant'],
    ['de', 'Weiter'],
  ] as const)('%s', (lang, text) => {
    setLocale(lang);
    expect(OS.setup.next).toBe(text);
  });
});
