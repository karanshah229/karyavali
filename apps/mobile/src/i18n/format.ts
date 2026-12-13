import { getLocales } from 'expo-localization';

import { fillTemplate, LOCALE_INTL_TAG, pluralText, type PluralForms } from '@karyavali/shared';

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
    return new Intl.DateTimeFormat(intlLocale(), options).format(d);
  } catch {
    return d.toDateString();
  }
}
