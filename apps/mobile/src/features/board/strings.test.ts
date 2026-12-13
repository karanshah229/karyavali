import { useLocaleStore } from '@/i18n';

import { monthTitle } from './domain/calendar';
import { alsoShownText } from './domain/linked';
import { LS } from './m3-strings';
import { BS } from './strings';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

afterEach(() => setLocale('en'));

describe('board strings (D16)', () => {
  it('switch language', () => {
    expect(BS.views.board).toBe('Board');
    expect(LS.views.calendar).toBe('Calendar');
    setLocale('hi');
    expect(BS.newTask).toBe('नया काम');
    expect(LS.views.calendar).toBe('कैलेंडर');
    setLocale('fr');
    expect(BS.newTask).toBe('Nouvelle tâche');
    expect(LS.views.table).toBe('Table');
    setLocale('de');
    expect(BS.newTask).toBe('Neue Aufgabe');
    expect(LS.views.table).toBe('Tabelle');
  });

  it('counts and dates follow the language', () => {
    setLocale('fr');
    expect(alsoShownText({ kind: 'task', mirrorCount: 1 } as never)).toBe(
      'Aussi affichée dans 1 autre projet',
    );
    setLocale('de');
    expect(monthTitle(2026, 11)).toBe('Dezember 2026');
  });
});
