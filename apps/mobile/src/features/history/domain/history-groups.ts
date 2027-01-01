import { dayDiff, formatDayMonth, formatTime } from '@/features/tasks/domain/dates';
import { DS } from '@/i18n/date-strings';
import { formatDateTime, formatDayMonth as dayMonthIn, relativeDayName } from '@/i18n/format';
import { relativeTime } from '@/lib/time';

import { historyStrings as H } from '../strings';

import type { HistorySentence } from './history-sentences';

/** Consecutive entries by the same person within this window share one avatar (ux-spec T3). */
export const SAME_ACTOR_WINDOW_MS = 2 * 60_000;

export type HistoryRow = HistorySentence & {
  /** False when the previous row is by the same person within 2 minutes. */
  showAvatar: boolean;
  /** "5 min ago"; null for pending entries (server time will be used, decision #11). */
  relative: string | null;
  /** "5 Dec 14:05": in place of `relative` for who chose Date and time (KD-98). */
  dateTime: string | null;
  /** "Fri 5 Dec 14:05", shown on long-press and read by screen readers. */
  absolute: string | null;
  pending: boolean;
};

export type HistoryGroup = {
  key: string;
  title: string | null;
  pending: boolean;
  rows: HistoryRow[];
};

/** Newest first. Sentences without a time go first (they are the newest). */
export function sortNewestFirst(sentences: readonly HistorySentence[]): HistorySentence[] {
  return [...sentences].sort((a, b) => (b.atMs ?? Infinity) - (a.atMs ?? Infinity));
}

function toRows(
  sentences: readonly HistorySentence[],
  nowMs: number,
  pending: boolean,
): HistoryRow[] {
  return sentences.map((s, i) => {
    const prev = sentences[i - 1];
    const sameActor =
      !!prev &&
      prev.actorId === s.actorId &&
      (pending ||
        (prev.atMs != null &&
          s.atMs != null &&
          Math.abs(prev.atMs - s.atMs) <= SAME_ACTOR_WINDOW_MS));
    return {
      ...s,
      showAvatar: !sameActor,
      relative: pending || s.atMs == null ? null : relativeTime(s.atMs, nowMs),
      dateTime: pending || s.atMs == null ? null : formatDateTime(s.atMs, nowMs),
      absolute:
        pending || s.atMs == null ? null : `${formatDayMonth(s.atMs, nowMs)} ${formatTime(s.atMs)}`,
      pending,
    };
  });
}

/** "Today", "Yesterday", "3 Dec" (T8 day headers). */
export function dayTitle(ms: number, nowMs: number): string {
  const diff = dayDiff(nowMs, ms);
  if (diff === 0 || diff === -1) return relativeDayName(ms, nowMs) ?? '';
  return dayMonthIn(ms, nowMs, { weekday: false });
}

/**
 * Builds the History list: an optional "Waiting to sync" group first (local, unsynced changes),
 * then server entries newest first. `byDay` splits server entries under day headers (T8); without
 * it they form one untitled group (T3).
 */
export function buildHistoryGroups(
  server: readonly HistorySentence[],
  pending: readonly HistorySentence[],
  nowMs: number,
  byDay: boolean,
): HistoryGroup[] {
  const groups: HistoryGroup[] = [];
  if (pending.length > 0)
    groups.push({
      key: 'pending',
      title: H.waitingToSync,
      pending: true,
      rows: toRows(pending, nowMs, true),
    });
  const sorted = sortNewestFirst(server);
  if (!byDay) {
    if (sorted.length > 0)
      groups.push({ key: 'all', title: null, pending: false, rows: toRows(sorted, nowMs, false) });
    return groups;
  }
  let current: { key: string; title: string; items: HistorySentence[] } | null = null;
  const days: { key: string; title: string; items: HistorySentence[] }[] = [];
  for (const s of sorted) {
    const title = s.atMs == null ? DS.today : dayTitle(s.atMs, nowMs);
    if (!current || current.title !== title) {
      current = { key: `day:${title}`, title, items: [] };
      days.push(current);
    }
    current.items.push(s);
  }
  for (const d of days)
    groups.push({
      key: d.key,
      title: d.title,
      pending: false,
      rows: toRows(d.items, nowMs, false),
    });
  return groups;
}
