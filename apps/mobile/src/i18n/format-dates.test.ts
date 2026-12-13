import { formatDueDate } from '@/data/dates';
import { relativeTime } from '@/lib/time';

import { formatDayMonth, formatMonthYear, formatRelativeDate, formatTimeAgo } from './format';
import { useLocaleStore } from './index';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

// Monday 30 November 2026, noon.
const NOW = new Date(2026, 10, 30, 12).getTime();
const DAY = 86_400_000;

describe('date helpers in every language (16.1, D16)', () => {
  it('keeps the English forms', () => {
    expect(formatRelativeDate(NOW, NOW)).toBe('Today');
    expect(formatRelativeDate(NOW + 4 * DAY, NOW)).toBe('Fri');
    expect(formatRelativeDate(NOW + 10 * DAY, NOW)).toBe('Thu 10 Dec');
    expect(formatDayMonth(NOW, NOW, { weekday: false })).toBe('30 Nov');
    expect(formatMonthYear(NOW)).toBe('November 2026');
    expect(formatTimeAgo(NOW - 5 * 60_000, NOW)).toBe('5 min ago');
    expect(formatTimeAgo(NOW - 10_000, NOW, true)).toBe('Just now');
  });

  it.each([
    ['hi', 'आज', 'कल', '5 मिनट पहले', '3 दिन पहले'],
    ['fr', "Aujourd'hui", 'Demain', 'il y a 5 min', 'il y a 3 jours'],
    ['de', 'Heute', 'Morgen', 'vor 5 Min.', 'vor 3 Tagen'],
  ] as const)('%s: relative days and time ago', (lang, today, tomorrow, min, days) => {
    setLocale(lang);
    expect(formatDueDate(NOW, NOW)).toBe(today);
    expect(formatRelativeDate(NOW + DAY, NOW)).toBe(tomorrow);
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe(min);
    expect(relativeTime(NOW - 3 * DAY, NOW)).toBe(days);
  });

  it('writes month and weekday names in the language', () => {
    setLocale('fr');
    expect(formatMonthYear(NOW)).toMatch(/novembre 2026/);
    expect(formatRelativeDate(NOW + 10 * DAY, NOW)).toMatch(/jeu.*10 déc/);
    setLocale('de');
    expect(formatDayMonth(NOW, NOW, { weekday: false })).toMatch(/30\. Nov/);
    setLocale('hi');
    expect(formatMonthYear(NOW)).toMatch(/नवंबर/);
  });
});
