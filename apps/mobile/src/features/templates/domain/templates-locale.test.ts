import { useLocaleStore } from '@/i18n';

import { TS } from '../strings';
import { builtInEntries, savedTemplateSubtitle, templateFootnote } from './templates';

jest.mock('expo-localization', () => ({ getLocales: () => [] }));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

describe('templates in every language (D16)', () => {
  it('shows strings and built-ins in the app language', () => {
    setLocale('hi');
    expect(TS.j22.title).toBe('टेम्पलेट');
    expect(builtInEntries()[0]?.template.name).toBe('घर');
    setLocale('fr');
    expect(TS.j23.use).toBe('Utiliser le modèle');
    const trip = builtInEntries()[1]!;
    expect(trip.template.name).toBe('Voyage');
    expect(trip.subtitle).toBe('Transport, logement et réservations');
    setLocale('de');
    expect(TS.j24.save).toBe('Erstellen');
    // Create uses this content: the new project's Statuses are in the creator's language.
    expect(builtInEntries()[0]?.template.columns.map((c) => c.name)).toEqual([
      'Offen',
      'In Arbeit',
      'Erledigt',
    ]);
  });

  it('counts with plural rules (French singular for 0 and 1)', () => {
    setLocale('fr');
    expect(savedTemplateSubtitle({ columns: [], starterTasks: [] })).toBe('0 statut · 0 tâche');
    setLocale('de');
    const home = builtInEntries()[0]!.template;
    expect(templateFootnote(home, true)).toBe(
      'Startet mit Offen, In Arbeit und Erledigt und 4 Tags.',
    );
  });
});
