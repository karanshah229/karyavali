import { dayTitle as historyDayTitle } from '@/features/history/domain/history-groups';
import { relativeTime } from '@/features/inbox/domain/inbox-view';
import { formatDate } from '@/features/tasks/domain/dates';

import { useLocaleStore } from './locale';

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

// Monday 30 November 2026, noon.
const NOW = new Date(2026, 10, 30, 12).getTime();
const DAY = 86_400_000;

describe('relative dates outside the date helpers follow the app language (D16)', () => {
  it('task due dates', () => {
    expect(formatDate(NOW + DAY, NOW)).toBe('Tomorrow');
    setLocale('de');
    expect(formatDate(NOW + DAY, NOW)).toBe('Morgen');
    expect(formatDate(NOW - DAY, NOW)).toBe('Gestern');
    setLocale('hi');
    expect(formatDate(NOW, NOW)).toBe('आज');
  });

  it('History day headers', () => {
    setLocale('fr');
    expect(historyDayTitle(NOW, NOW)).toBe("Aujourd'hui");
    expect(historyDayTitle(NOW - DAY, NOW)).toBe('Hier');
    expect(historyDayTitle(NOW - 10 * DAY, NOW)).toMatch(/20 nov/);
  });

  it('Inbox meta time', () => {
    setLocale('de');
    expect(relativeTime(NOW - 3 * DAY, NOW)).toMatch(/^Fr/);
    expect(relativeTime(NOW - 10 * DAY, NOW)).toMatch(/20\. Nov/);
  });
});
