import { useLocaleStore } from '@/i18n';

import { GS, peopleCount } from './strings';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

afterEach(() => setLocale('en'));

describe('groups strings (D16)', () => {
  it('switch language', () => {
    expect(GS.title).toBe('Groups');
    expect(peopleCount(1)).toBe('1 person');
    expect(peopleCount(3)).toBe('3 people');
    setLocale('hi');
    expect(GS.title).toBe('ग्रुप');
    expect(peopleCount(3)).toBe('3 लोग');
    setLocale('fr');
    expect(GS.newLabel).toBe('Nouveau groupe');
    expect(peopleCount(0)).toBe('0 personne');
    setLocale('de');
    expect(GS.newLabel).toBe('Neue Gruppe');
    expect(peopleCount(1)).toBe('1 Person');
  });
});
