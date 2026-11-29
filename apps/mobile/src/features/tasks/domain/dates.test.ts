import {
  addDays,
  dateOnly,
  dayDiff,
  defaultTime,
  dueState,
  formatDate,
  formatDateSpoken,
  formatDayMonth,
  presetDate,
  withTime,
} from './dates';

const NOW = new Date(2026, 10, 29, 15, 0).getTime(); // Sunday 29 Nov 2026
const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m, d, h, min).getTime();

describe('formatDate (ux-spec §16.1)', () => {
  it('says Today, Tomorrow, Yesterday', () => {
    expect(formatDate(at(2026, 10, 29), NOW)).toBe('Today');
    expect(formatDate(at(2026, 10, 30), NOW)).toBe('Tomorrow');
    expect(formatDate(at(2026, 10, 28), NOW)).toBe('Yesterday');
  });
  it('uses the weekday for the next 6 days, then "Fri 5 Dec"', () => {
    expect(formatDate(at(2026, 11, 4), NOW)).toBe('Fri');
    expect(formatDate(at(2026, 11, 6), NOW)).toBe('Sun 6 Dec');
    expect(formatDate(at(2026, 10, 20), NOW)).toBe('Fri 20 Nov');
  });
  it('adds the year only for other years', () => {
    expect(formatDate(at(2027, 0, 8), NOW)).toBe('Fri 8 Jan 2027');
    expect(formatDayMonth(at(2026, 0, 2), NOW)).toBe('Fri 2 Jan');
  });
  it('adds the time when the date has one', () => {
    expect(formatDate(at(2026, 10, 29, 17, 30), NOW, true)).toMatch(/^Today \S/);
  });
  it('spells weekdays out for screen readers', () => {
    expect(formatDateSpoken(at(2026, 11, 4), NOW)).toBe('Friday');
    expect(formatDateSpoken(at(2026, 10, 30), NOW)).toBe('Tomorrow');
  });
});

describe('dueState', () => {
  it('handles none, overdue, today and upcoming', () => {
    expect(dueState(null, NOW)).toBe('none');
    expect(dueState(at(2026, 10, 28), NOW)).toBe('overdue');
    expect(dueState(at(2026, 10, 29, 9), NOW)).toBe('today');
    expect(dueState(at(2026, 10, 29, 9), NOW, true)).toBe('overdue');
    expect(dueState(at(2026, 10, 29, 18), NOW, true)).toBe('today');
    expect(dueState(at(2026, 11, 1), NOW)).toBe('upcoming');
  });
  it('never marks a done task overdue', () => {
    expect(dueState(at(2026, 10, 1), NOW, false, true)).toBe('upcoming');
    expect(dueState(at(2026, 10, 29, 9), NOW, true, true)).toBe('today');
  });
});

describe('presets and helpers', () => {
  it('Today, Tomorrow and Next week (next Monday) at local noon', () => {
    expect(presetDate('today', NOW)).toBe(at(2026, 10, 29));
    expect(presetDate('tomorrow', NOW)).toBe(at(2026, 10, 30));
    expect(presetDate('nextWeek', NOW)).toBe(at(2026, 10, 30)); // Sunday → Monday
    expect(presetDate('nextWeek', at(2026, 10, 30, 8))).toBe(at(2026, 11, 7)); // Monday → next Monday
    expect(presetDate('nextWeek', at(2026, 11, 5))).toBe(at(2026, 11, 7)); // Saturday
  });
  it('combines day and time; default time is 9:00', () => {
    expect(withTime(at(2026, 11, 1), at(2020, 0, 1, 17, 45))).toBe(at(2026, 11, 1, 17, 45));
    expect(defaultTime(at(2026, 11, 1))).toBe(at(2026, 11, 1, 9));
    expect(dateOnly(at(2026, 11, 1, 23, 59))).toBe(at(2026, 11, 1));
  });
  it('counts calendar days across months', () => {
    expect(dayDiff(at(2026, 10, 30, 23), at(2026, 11, 1, 1))).toBe(1);
    expect(addDays(at(2026, 11, 31), 1)).toBe(at(2027, 0, 1));
  });
});
