import { formatTimeAgo } from '@/i18n/format';

/**
 * Short relative time in the app language: "just now", "5 min ago", "2 h ago", "yesterday",
 * "3 days ago", else the date ("5 Dec"). See `formatTimeAgo` (i18n/format.ts).
 */
export function relativeTime(thenMs: number, nowMs: number): string {
  return formatTimeAgo(thenMs, nowMs);
}
