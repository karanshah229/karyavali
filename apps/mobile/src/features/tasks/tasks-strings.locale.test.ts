import type { DueInfo } from '@karyavali/shared';

import { useLocaleStore } from '@/i18n';

import { AS } from './attachment-strings';
import { CS } from './collab-strings';
import { dayShort, monthOptionLabels, unitWord } from './domain/repeat';
import { spokenDuration } from './domain/time-spent';
import { m3Strings } from './m3-strings';
import { shareStrings } from './share-strings';
import { taskStrings } from './strings';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
  getCalendars: () => [{ firstWeekday: 2 }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

const sat: DueInfo = {
  dueAtMs: Date.UTC(2026, 11, 5, 12),
  dueHasTime: false,
  dueDate: '2026-12-05',
};

describe('task strings follow the app language', () => {
  it.each([
    ['en', 'Subtask', 'Share on WhatsApp', 'Attachments', 'Relations', 'Time spent'],
    ['hi', 'उप-काम', 'WhatsApp पर शेयर करें', 'अटैचमेंट', 'संबंध', 'लगा समय'],
    ['fr', 'Sous-tâche', 'Partager sur WhatsApp', 'Pièces jointes', 'Relations', 'Temps passé'],
    ['de', 'Unteraufgabe', 'Über WhatsApp teilen', 'Anhänge', 'Beziehungen', 'Erfasste Zeit'],
  ] as const)('%s', (locale, subtask, share, attachments, relations, time) => {
    setLocale(locale);
    expect(taskStrings.detail.addDetailsMenu.subtask).toBe(subtask);
    expect(shareStrings.title).toBe(share);
    expect(AS.section.header).toBe(attachments);
    expect(CS.relations.header).toBe(relations);
    expect(m3Strings.time.title).toBe(time);
  });

  it('counts, weekdays and durations use the active language', () => {
    setLocale('de');
    expect(spokenDuration(61)).toBe('1 Stunde 1 Minute');
    expect(unitWord('week', 2)).toBe('Wochen');
    expect(dayShort('mon')).toBe('Mo');
    expect(monthOptionLabels(sat, 'Asia/Kolkata').weekday).toBe('Am ersten Samstag');
    setLocale('fr');
    // French treats 0 as singular.
    expect(spokenDuration(0)).toBe('0 minute');
    expect(unitWord('day', 1)).toBe('jour');
  });
});
