import { getLocales } from 'expo-localization';

import { fillTemplate, LOCALE_INTL_TAG, pluralText, type PluralForms } from '@karyavali/shared';

import { DS } from './date-strings';
import { getLocale } from './locale';

/**
 * Intl tag for dates and numbers in the active language. When the phone is set to the same
 * language, its own tag (with region, e.g. "en-GB", "de-AT") is used; otherwise the default region.
 */
export function intlLocale(): string {
  const locale = getLocale();
  try {
    const device = getLocales()[0];
    if (device?.languageCode === locale && device.languageTag) return device.languageTag;
  } catch {
    // no native module (tests, web): fall through
  }
  return LOCALE_INTL_TAG[locale];
}

/** Fills `{name}` placeholders: fmt('Sent to {phone}.', { phone }) */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return fillTemplate(template, vars);
}

/**
 * Plural text in the active language: plural(n, { one: '{n} task', other: '{n} tasks' }).
 * `{n}` is n, formatted for the language. Use for every count instead of `n === 1 ? … : …`
 * (French and Hindi treat 0 as singular).
 */
export function plural(
  n: number,
  forms: PluralForms,
  vars: Record<string, string | number> = {},
): string {
  return pluralText(getLocale(), n, forms, { n: formatNumber(n), ...vars });
}

export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(intlLocale(), options).format(n);
  } catch {
    return String(n);
  }
}

/** Date (and time) in the active language: formatDate(d, { day: 'numeric', month: 'short' }). */
export function formatDate(date: Date | number, options: Intl.DateTimeFormatOptions): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  try {
    return cached(intlLocale(), options).format(d);
  } catch {
    return d.toDateString();
  }
}

// ---------- dates (ux-spec 16.1) ----------

/**
 * Tag for written dates. English keeps the 16.1 day-month form ("Fri 5 Dec", en-GB names); other
 * languages use their own tag and order ("ven. 5 déc.", "Fr., 5. Dez.").
 */
export function dateLocale(): string {
  return getLocale() === 'en' ? 'en-GB' : intlLocale();
}

// Intl objects are costly to build: one per tag and options (js-hoist-intl).
const formatters = new Map<string, Intl.DateTimeFormat>();

function cached(tag: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${tag ?? 'device'}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(tag, options);
    formatters.set(key, f);
  }
  return f;
}

/** A cached Intl.DateTimeFormat for written dates in the active language. */
export function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return cached(dateLocale(), options);
}

/** Time of day ("9:30 am", "09:30"): the phone's own format in English, else the language's. */
export function formatTime(ms: number): string {
  const tag = getLocale() === 'en' ? undefined : intlLocale();
  return cached(tag, { hour: 'numeric', minute: '2-digit' }).format(ms);
}

/** "Fri" / "Friday" / "F". */
export function formatWeekday(ms: number, style: 'short' | 'long' | 'narrow' = 'short'): string {
  return dateFormatter({ weekday: style }).format(ms);
}

/** "December 2026", or "December" without the year. */
export function formatMonthYear(ms: number, withYear = true): string {
  return dateFormatter({ month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(ms);
}

/**
 * "Fri 5 Dec"; the year is added when `ms` is not in `nowMs`'s year ("Fri 5 Dec 2027").
 * `weekday: false` gives "5 Dec"; `long` gives "Friday 5 December"; `year` forces the year on or off.
 */
export function formatDayMonth(
  ms: number,
  nowMs: number,
  opts: { weekday?: boolean; long?: boolean; year?: boolean } = {},
): string {
  const withYear = opts.year ?? new Date(ms).getFullYear() !== new Date(nowMs).getFullYear();
  const dayMonth: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: opts.long ? 'long' : 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  };
  if (opts.weekday === false) return dateFormatter(dayMonth).format(ms);
  const weekday = opts.long ? 'long' : 'short';
  if (getLocale() === 'en')
    return `${formatWeekday(ms, weekday)} ${dateFormatter(dayMonth).format(ms)}`;
  return dateFormatter({ weekday, ...dayMonth }).format(ms);
}

/** Whole calendar days from `nowMs`'s day to `ms`'s day (0 today, 1 tomorrow). DST-safe. */
export function calendarDays(nowMs: number, ms: number): number {
  const a = new Date(nowMs);
  const b = new Date(ms);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

/** "Today", "Tomorrow" or "Yesterday" in the active language, else null. */
export function relativeDayName(ms: number, nowMs: number): string | null {
  const diff = calendarDays(nowMs, ms);
  if (diff === 0) return DS.today;
  if (diff === 1) return DS.tomorrow;
  if (diff === -1) return DS.yesterday;
  return null;
}

/**
 * Due-date label (16.1): "Today", "Tomorrow", "Yesterday", the weekday for the next 6 days
 * ("Fri"), else "Fri 5 Dec" (year only when not this year).
 */
export function formatRelativeDate(ms: number, nowMs: number): string {
  const named = relativeDayName(ms, nowMs);
  if (named) return named;
  const diff = calendarDays(nowMs, ms);
  if (diff > 1 && diff < 7) return formatWeekday(ms);
  return formatDayMonth(ms, nowMs);
}

/** "31 Dec 08:20", with the year when it is not this year (KD-98). */
export function formatDateTime(ms: number, nowMs: number): string {
  return `${formatDayMonth(ms, nowMs, { weekday: false })} ${formatTime(ms)}`;
}

/**
 * Short time ago: "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago", else "5 Dec"
 * (with the year when not this year). `start` = the form that begins a line ("Just now",
 * "Yesterday").
 */
export function formatTimeAgo(thenMs: number, nowMs: number, start = false): string {
  const minutes = Math.floor(Math.max(0, nowMs - thenMs) / 60_000);
  if (minutes < 1) return start ? DS.ago.justNowStart : DS.ago.justNow;
  if (minutes < 60) return fmt(DS.ago.minutes, { n: formatNumber(minutes) });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fmt(DS.ago.hours, { n: formatNumber(hours) });
  const days = Math.floor(hours / 24);
  if (days === 1) return start ? DS.yesterday : DS.ago.yesterday;
  if (days < 7) return plural(days, { one: DS.ago.dayOne, other: DS.ago.days });
  return formatDayMonth(thenMs, nowMs, { weekday: false });
}
