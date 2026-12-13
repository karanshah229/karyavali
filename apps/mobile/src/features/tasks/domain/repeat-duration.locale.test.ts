import { useLocaleStore } from '@/i18n/locale';

import { repeatsLine, repeatSummary } from './repeat';
import { formatDuration } from './time-spent';

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

const r = {
  freq: 'weekly' as const,
  interval: 2,
  byWeekday: ['mon' as const, 'thu' as const],
  monthMode: 'day' as const,
  anchor: { day: 1, month: 12, week: null, weekday: null, time: null },
};

describe('repeat summary and durations follow the app language (D16)', () => {
  it.each([
    ['en', 'Repeats every 2 weeks on Monday and Thursday', '2h 30m'],
    ['hi', 'हर 2 हफ़्ते सोमवार और गुरुवार को दोहराता है', '2 घं 30 मि'],
    ['fr', 'Se répète toutes les 2 semaines le lundi et jeudi', '2 h 30 min'],
    ['de', 'Wiederholt sich alle 2 Wochen am Montag und Donnerstag', '2 Std. 30 Min.'],
  ] as const)('%s', (locale, line, duration) => {
    setLocale(locale);
    expect(repeatsLine(r)).toBe(line);
    expect(formatDuration(150)).toBe(duration);
  });

  it('summary keeps its capital for list rows', () => {
    setLocale('de');
    expect(repeatSummary(r)).toBe('Alle 2 Wochen am Montag und Donnerstag');
  });
});
