import { getCalendars } from 'expo-localization';

/** The device's IANA zone and 12/24-hour clock (expo-localization). */
export function deviceClock(): { timeZone: string | null; uses24h: boolean } {
  try {
    const cal = getCalendars()[0];
    return { timeZone: cal?.timeZone ?? null, uses24h: cal?.uses24hourClock === true };
  } catch {
    return { timeZone: null, uses24h: false };
  }
}
