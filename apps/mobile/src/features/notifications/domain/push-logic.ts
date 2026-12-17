/**
 * Pure push logic (ux-spec 12.16, F6, P7; shared notifications.ts PushData): permission status,
 * when to prime, the notifications-off row's 30-day hide, the tap target of a push and the
 * reminder footnote time. No native modules here.
 */
import {
  DATE_ONLY_REMINDER_HOUR,
  isInboxType,
  PUSH_CATEGORIES,
  type PushCategory,
} from '@karyavali/shared';

import { targetOf, type InboxTarget } from '@/features/inbox/domain/inbox-view';

export type PushPermission = 'granted' | 'denied' | 'undetermined';

/** RN Firebase AuthorizationStatus: -1 not determined, 0 denied, 1 authorized, 2 provisional, 3 ephemeral. */
export function permissionFromIos(status: number): PushPermission {
  if (status < 0) return 'undetermined';
  return status === 0 ? 'denied' : 'granted';
}

/**
 * Android 13+ POST_NOTIFICATIONS: `check` cannot tell "never asked" from "denied", so a local
 * flag remembers whether the app asked. Below Android 13 notifications are on by default.
 */
export function permissionFromAndroid(args: {
  apiLevel: number;
  granted: boolean;
  asked: boolean;
}): PushPermission {
  if (args.apiLevel < 33) return 'granted';
  if (args.granted) return 'granted';
  return args.asked ? 'denied' : 'undetermined';
}

export const HIDE_OFF_ROW_MS = 30 * 24 * 60 * 60 * 1000;

/** Inbox "Notifications are off" row (12.3): permission off or never asked, not hidden in 30 days. */
export function showNotificationsOffRow(
  permission: PushPermission | 'unknown',
  dismissedAtMs: number | null | undefined,
  nowMs: number,
): boolean {
  if (permission === 'granted' || permission === 'unknown') return false;
  return !dismissedAtMs || nowMs - dismissedAtMs >= HIDE_OFF_ROW_MS;
}

export type PrimingReason = 'assign' | 'inbox';

/** First-time setup just asked: the automatic priming card waits this long (KD-1). */
export const PRIMING_SNOOZE_MS = 24 * 60 * 60 * 1000;

/** The priming card shows once per reason, only while the system has never asked (F6). */
export function shouldPrime(
  permission: PushPermission | 'unknown',
  shown: Partial<Record<PrimingReason, boolean>>,
  reason: PrimingReason,
  snoozedAtMs: number | null,
  nowMs: number,
): boolean {
  if (snoozedAtMs !== null && nowMs - snoozedAtMs < PRIMING_SNOOZE_MS) return false;
  return permission === 'undetermined' && !shown[reason];
}

/** Push data (all strings, E35) → the Inbox row to mark read and where to go. */
export function pushTarget(
  data: Record<string, unknown> | undefined | null,
): { inboxId: string | null; target: InboxTarget } | null {
  if (!data) return null;
  const str = (k: string) => (typeof data[k] === 'string' && data[k] ? (data[k] as string) : null);
  const type = str('type');
  if (!type || !isInboxType(type)) return null;
  return {
    inboxId: str('inboxId'),
    target: targetOf({
      id: str('inboxId') ?? '',
      type,
      projectId: str('projectId'),
      taskId: str('taskId'),
      commentId: str('commentId'),
      meta: {},
    }),
  };
}

/** Android channels, one per P7 switch (12.16); importance 4 for direct asks, 3 otherwise. */
export function channelSpecs(names: Record<PushCategory, string>) {
  return PUSH_CATEGORIES.map((id) => ({
    id,
    name: names[id],
    importance: id === 'assignments' || id === 'mentions' || id === 'reminders' ? 4 : 3,
  }));
}

/** "9:00 AM" or "09:00": the date-only reminder hour in the device's 12/24-hour format. */
export function reminderHourLabel(uses24h: boolean): string {
  const h = DATE_ONLY_REMINDER_HOUR;
  if (uses24h) return `${String(h).padStart(2, '0')}:00`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${h < 12 ? 'AM' : 'PM'}`;
}

/** A due time in the device's 12/24-hour format (Inbox reminder rows). */
export function formatClock(ms: number, uses24h: boolean): string {
  const d = new Date(ms);
  const m = String(d.getMinutes()).padStart(2, '0');
  if (uses24h) return `${String(d.getHours()).padStart(2, '0')}:${m}`;
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
