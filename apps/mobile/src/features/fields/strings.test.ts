import { useLocaleStore } from '@/i18n';

import { formatFieldNumber } from './domain/field-format';
import { FS } from './strings';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

afterEach(() => setLocale('en'));

describe('fields strings (D16)', () => {
  it('switch language', () => {
    expect(FS.list.title).toBe('Fields');
    setLocale('hi');
    expect(FS.list.title).toBe('फ़ील्ड');
    setLocale('fr');
    expect(FS.list.title).toBe('Champs');
    setLocale('de');
    expect(FS.list.title).toBe('Felder');
  });

  it('numbers use the language format', () => {
    expect(formatFieldNumber(1250.5)).toBe('1,250.5');
    setLocale('de');
    expect(formatFieldNumber(1250.5)).toBe('1.250,5');
  });
});
