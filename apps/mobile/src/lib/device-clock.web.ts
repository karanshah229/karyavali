/** The browser's time zone, and the 12/24-hour clock of its language. */
export function deviceClock(language = navigator.language): {
  timeZone: string | null;
  uses24h: boolean;
} {
  const options = new Intl.DateTimeFormat(language, { hour: 'numeric' }).resolvedOptions();
  return { timeZone: options.timeZone || null, uses24h: !!options.hourCycle?.startsWith('h2') };
}
