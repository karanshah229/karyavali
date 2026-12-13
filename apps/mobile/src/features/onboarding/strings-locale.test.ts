import { useLocaleStore } from '@/i18n';

import { OS } from './strings';

jest.mock('expo-localization', () => ({ getLocales: () => [] }));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

describe('onboarding strings (D16)', () => {
  it.each([
    ['en', 'Get started'],
    ['hi', 'शुरू करें'],
    ['fr', 'Commencer'],
    ['de', 'Los geht’s'],
  ] as const)('%s', (lang, text) => {
    setLocale(lang);
    expect(OS.intro.getStarted).toBe(text);
  });
});
