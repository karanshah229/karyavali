const MONTH_MS = 30 * 86_400_000;

/**
 * Whether two zone names keep the same clock over the next year. Chrome says "Asia/Calcutta" where
 * Android says "Asia/Kolkata"; compared by name, a phone and a browser would keep overwriting each
 * other's setting.
 */
export function sameTimeZone(a: string, b: string, nowMs: number): boolean {
  if (a === b) return true;
  try {
    const clock = (timeZone: string) => {
      const format = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      return Array.from({ length: 12 }, (_, i) => format.format(nowMs + i * MONTH_MS)).join();
    };
    return clock(a) === clock(b);
  } catch {
    return false;
  }
}
