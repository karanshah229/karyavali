import { doc, serverTimestamp, setDoc, type DocumentData } from '@react-native-firebase/firestore';

import {
  dismissCard,
  paths,
  resolvePrefs,
  setAccountApprover,
  setDefaultProject,
  setDigest,
  setPushPref,
  setReminderLead,
  setTimeStyle,
  setTimeZone,
  type DismissableCard,
  type Prefs,
  type PushCategory,
  type ReminderLead,
  type TimeStyle,
  type TimestampLike,
} from '@karyavali/shared';

import { useLiveDoc } from '@/data/subscribe';
import { commit } from '@/data/write';
import { deviceClock } from '@/lib/device-clock';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { sameTimeZone } from '../domain/time-zone';

export { deviceClock };

/**
 * P7 settings at people/{pid}/prefs/main (E24): per account, synced to every phone. Writes merge
 * and never wait (offline they save on the phone and sync). Missing fields read as the defaults.
 */
export type ResolvedPrefs = ReturnType<typeof resolvePrefs> & { stored: boolean };

export function usePrefs(): { prefs: ResolvedPrefs; loading: boolean } {
  const pid = useAuthStore((s) => s.pid);
  const state = useLiveDoc(
    pid ? `prefs:${pid}` : null,
    () => doc(db(), paths.prefs(pid as string)),
    (d) => (d.data() ?? null) as Partial<Prefs<TimestampLike>> | null,
  );
  return {
    prefs: { ...resolvePrefs(state.data), stored: !!state.data },
    loading: state.loading,
  };
}

function write(patch: object, label: string) {
  const pid = useAuthStore.getState().pid;
  if (!pid) return;
  commit(setDoc(doc(db(), paths.prefs(pid)), patch as DocumentData, { merge: true }), { label });
}

export function savePushPref(category: PushCategory, on: boolean): void {
  write(setPushPref(category, on, serverTimestamp()), 'Notifications');
}

export function saveReminderLead(lead: ReminderLead): void {
  write(setReminderLead(lead, serverTimestamp()), 'Notifications');
}

/** P7 "Daily summary" switch and time (prefs.digest, merged; 12A.15). */
export function saveDigest(changes: { enabled?: boolean; time?: string }): void {
  write(setDigest(changes, serverTimestamp()), 'Notifications');
}

/** KD-94: who approves in every project you own that names nobody itself. */
export function saveAccountApprover(approver: string | null): void {
  write(setAccountApprover(approver, serverTimestamp()), 'Approver');
}

/** KD-101: where a new task outside a project starts; null: Personal. */
export function saveDefaultProject(projectId: string | null): void {
  write(setDefaultProject(projectId, serverTimestamp()), 'Default project');
}

/** KD-98: how past moments are shown. */
export function saveTimeStyle(style: TimeStyle): void {
  write(setTimeStyle(style, serverTimestamp()), 'Show times as');
}

export function saveDismissedCard(card: DismissableCard): void {
  write(dismissCard(card, Date.now(), serverTimestamp()), 'Notifications');
}

/** Keeps prefs.timeZone in step with the phone (date-only reminders at 9:00 local, day groups). */
export function syncTimeZone(prefs: Pick<ResolvedPrefs, 'timeZone' | 'stored'>): void {
  const { timeZone } = deviceClock();
  if (!timeZone) return;
  if (prefs.stored && sameTimeZone(prefs.timeZone, timeZone, Date.now())) return;
  const pid = useAuthStore.getState().pid;
  if (!pid) return;
  try {
    const patch = setTimeZone(timeZone, serverTimestamp()) as DocumentData;
    // Not tracked as a pending write: the person made no change, so it must not block signing out.
    void setDoc(doc(db(), paths.prefs(pid)), patch, { merge: true }).catch(() => undefined);
  } catch {
    // Unknown zone name on this phone: keep the stored one.
  }
}
