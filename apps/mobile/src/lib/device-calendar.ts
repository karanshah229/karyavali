import { getCalendars } from 'expo-localization';

/** The device's first day of the week: 1 = Sunday … 7 = Saturday; null when unknown. */
export function deviceFirstWeekday(): number | null {
  try {
    return getCalendars()[0]?.firstWeekday ?? null;
  } catch {
    return null;
  }
}
