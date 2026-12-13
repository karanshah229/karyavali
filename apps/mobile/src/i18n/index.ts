import { en } from './en';

/** Current dictionary. Only English until localisation is in scope. */
export const S = en;

/**
 * App language (D16). Translations read `useLocale()` in components or `getLocale()` elsewhere;
 * the choice is made in onboarding (O6) and Settings → Language (P14).
 */
export {
  APP_LOCALES,
  DEFAULT_LOCALE,
  getLocale,
  isAppLocale,
  LOCALE_ENGLISH_NAMES,
  LOCALE_NATIVE_NAMES,
  localeFromTag,
  useLocale,
  useLocaleStore,
  type AppLocale,
} from './locale';

/** Fills `{name}` placeholders: fmt('Sent to {phone}.', { phone }) */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}
