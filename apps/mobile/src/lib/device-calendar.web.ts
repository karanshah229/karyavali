type WeekLocale = Intl.Locale & {
  getWeekInfo?(): { firstDay: number };
  weekInfo?: { firstDay: number };
};

/**
 * First day of the week for the browser's language: 1 = Sunday … 7 = Saturday. expo-localization
 * reads a property browsers have dropped, and counts from Monday.
 */
export function deviceFirstWeekday(language = navigator.language): number | null {
  try {
    const locale = new Intl.Locale(language) as WeekLocale;
    const firstDay = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
    // Intl: 1 = Monday … 7 = Sunday.
    return firstDay ? (firstDay % 7) + 1 : null;
  } catch {
    return null;
  }
}
