/**
 * App languages (D16, F-7a). The contract for `people/{pid}.locale` (written through the
 * updateProfile callable) and the phone's language preference: one of LOCALES. Anything else
 * (missing, a device tag such as "hi-IN", an unknown language) resolves to a supported language
 * or English. Stored data (Status names, template names, task titles) is never translated.
 */
export const LOCALES = ['en', 'hi', 'fr', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** Each language's name in that language, for the language picker. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  hi: 'हिन्दी',
  fr: 'Français',
  de: 'Deutsch',
};

/** BCP 47 tag used for Intl date and number formatting when no better regional tag is known. */
export const LOCALE_INTL_TAG: Record<Locale, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  fr: 'fr-FR',
  de: 'de-DE',
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

/** "hi-IN" → "hi", "FR" → "fr", "es" / null / junk → "en". */
export function resolveLocale(v: unknown): Locale {
  if (typeof v !== 'string') return DEFAULT_LOCALE;
  const lang = v.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/**
 * CLDR cardinal category. Uses Intl.PluralRules when the engine has it (Node, newer Hermes) and the
 * CLDR rules of the four app languages otherwise: en/de "one" for exactly 1; hi/fr "one" for 0 and 1
 * (integers; fr also 1.5). Every app language has only "one" and "other" for whole numbers.
 */
export function pluralCategory(locale: Locale, n: number): PluralCategory {
  const Rules = (globalThis as { Intl?: { PluralRules?: typeof Intl.PluralRules } }).Intl
    ?.PluralRules;
  if (Rules) {
    try {
      return new Rules(LOCALE_INTL_TAG[locale]).select(n);
    } catch {
      // fall through to the built-in rules
    }
  }
  const abs = Math.abs(n);
  if (locale === 'hi' || locale === 'fr') return abs < 2 ? 'one' : 'other';
  return abs === 1 ? 'one' : 'other';
}

/** Fills `{name}` placeholders; unknown names stay as written. */
export function fillTemplate(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}

/** Plural forms of one message. `other` is required; `one` is used when the language says so. */
export type PluralForms = { one?: string; other: string } & Partial<
  Record<Exclude<PluralCategory, 'one' | 'other'>, string>
>;

/** Picks the plural form for n and fills it; `{n}` is n unless vars says otherwise. */
export function pluralText(
  locale: Locale,
  n: number,
  forms: PluralForms,
  vars: Record<string, string | number> = {},
): string {
  const form = forms[pluralCategory(locale, n)] ?? forms.other;
  return fillTemplate(form, { n, ...vars });
}

/** Placeholder names in a template, sorted ("{a} and {b}" → ["a", "b"]). For catalogue checks. */
export function placeholdersOf(template: string): string[] {
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ''))].sort();
}
