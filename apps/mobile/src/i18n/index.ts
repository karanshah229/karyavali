import { defineStrings } from './catalog';
import { de } from './de';
import { en } from './en';
import { fr } from './fr';
import { hi } from './hi';

/**
 * App strings in the active language (D16), English for anything not translated yet.
 * How to add or translate strings: .ai/engineering/i18n.md.
 */
export const S = defineStrings('core', en, { hi, fr, de });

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

export {
  calendarDays,
  dateFormatter,
  dateLocale,
  fmt,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatMonthYear,
  formatNumber,
  formatRelativeDate,
  formatTime,
  formatTimeAgo,
  formatWeekday,
  intlLocale,
  plural,
  relativeDayName,
} from './format';

export { useTimeAgo, useTimeStyle, useTimeStyleStore, type TimeAgo } from './time-style';
