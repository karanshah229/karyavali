import { useLocaleStore } from '@/i18n';

import { PLS } from './list-strings';
import { PS } from './strings';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

afterEach(() => setLocale('en'));

describe('projects strings (D16)', () => {
  it('switch language', () => {
    expect(PS.list.newProject).toBe('New project');
    expect(PLS.searchPlaceholder).toBe('Search projects');
    setLocale('hi');
    expect(PS.list.newProject).toBe('नया प्रोजेक्ट');
    expect(PLS.searchPlaceholder).toBe('प्रोजेक्ट खोजें');
    setLocale('fr');
    expect(PS.list.newProject).toBe('Nouveau projet');
    expect(PLS.searchPlaceholder).toBe('Rechercher des projets');
    setLocale('de');
    expect(PS.list.newProject).toBe('Neues Projekt');
    expect(PLS.searchPlaceholder).toBe('Projekte suchen');
  });
});
