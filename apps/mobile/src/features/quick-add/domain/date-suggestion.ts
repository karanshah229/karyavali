import { startOfDay } from '@/data/dates';

/**
 * Quick add date suggestion (ux-spec T2, A8): English words only, applied only when the user taps
 * the chip. Recognises "today", "tomorrow", a weekday ("fri", "friday") and "next week" (next
 * Monday) as whole words.
 */
export type DateSuggestion = {
  /** Local midnight of the suggested day (date-only due date). */
  dueMs: number;
  /** "Today" / "Tomorrow" / "Fri" / "Next week" (for "Due {label}"). */
  label: string;
  /** Title with the matched word(s) removed and spaces tidied. */
  title: string;
};

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function addDays(ms: number, days: number): number {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

function strip(title: string, match: RegExpMatchArray): string {
  const start = match.index ?? 0;
  return `${title.slice(0, start)} ${title.slice(start + match[0].length)}`
    .replace(/\s+/g, ' ')
    .trim();
}

export function suggestDate(title: string, nowMs: number): DateSuggestion | null {
  const nextWeek = title.match(/\bnext week\b/i);
  if (nextWeek) {
    const dow = new Date(nowMs).getDay();
    const days = (8 - dow) % 7 || 7;
    return { dueMs: addDays(nowMs, days), label: 'Next week', title: strip(title, nextWeek) };
  }
  const today = title.match(/\btoday\b/i);
  if (today) return { dueMs: addDays(nowMs, 0), label: 'Today', title: strip(title, today) };
  const tomorrow = title.match(/\btomorrow\b/i);
  if (tomorrow) {
    return { dueMs: addDays(nowMs, 1), label: 'Tomorrow', title: strip(title, tomorrow) };
  }
  const weekday = title.match(
    /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/i,
  );
  if (weekday) {
    const word = (weekday[1] ?? '').toLowerCase();
    const target = DAYS.includes(word) ? DAYS.indexOf(word) : SHORT.indexOf(word);
    const dow = new Date(nowMs).getDay();
    const days = (target - dow + 7) % 7 || 7;
    return {
      dueMs: addDays(nowMs, days),
      label: days === 1 ? 'Tomorrow' : (LABELS[target] ?? ''),
      title: strip(title, weekday),
    };
  }
  return null;
}
