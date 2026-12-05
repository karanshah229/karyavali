import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import {
  deleteToken,
  getInitialNotification,
  getToken,
  hasPermission,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import * as Application from 'expo-application';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { PermissionsAndroid, Platform } from 'react-native';

import { buildDevice, DIGEST_CHANNEL, paths, type DevicePlatform } from '@karyavali/shared';

import { newId } from '@/data/mutations';
import { commit } from '@/data/write';
import { setRead } from '@/features/inbox/data/inbox';
import { INBOX_PATH, openInboxTarget } from '@/features/inbox/navigation';
import { db, messaging } from '@/lib/firebase';
import { createChannels } from '@/lib/notify-native';
import { useAuthStore } from '@/stores/auth';
import { useUiStore, whenUiHydrated } from '@/stores/ui';

import {
  channelSpecs,
  permissionFromAndroid,
  permissionFromIos,
  pushTarget,
  type PushPermission,
} from '../domain/push-logic';
import { useNotifyLocal } from '../stores/notify-local';
import { NS } from '../strings';

/**
 * Push through React Native Firebase messaging (decisions-log 2026-12-05; ux-spec 12.16, F6):
 * - the permission is never asked cold: only from the priming card or "Turn on" (F6);
 * - this install's FCM token lives at people/{pid}/devices/{deviceId} (re-written on refresh,
 *   deleted on sign-out; Functions drop tokens FCM rejects);
 * - foreground: no banner (Android shows none for FCM in the foreground; iOS presentation is
 *   badge only via firebase.json), a light haptic, the badge follows the Inbox listener;
 * - tap: Inbox tab with the target pushed, and that row marked read.
 * Collapse (status-{taskId}) and grouping per task are set by the server in the payload.
 */

const ANDROID_POST_NOTIFICATIONS = 'android.permission.POST_NOTIFICATIONS' as const;

function apiLevel(): number {
  return Platform.OS === 'android' ? Number(Platform.Version) || 0 : 0;
}

/** Reads the system permission without asking. */
export async function readPermission(): Promise<PushPermission> {
  let status: PushPermission;
  try {
    if (Platform.OS === 'ios') status = permissionFromIos(await hasPermission(messaging()));
    else {
      const level = apiLevel();
      const granted =
        level >= 33 ? await PermissionsAndroid.check(ANDROID_POST_NOTIFICATIONS) : true;
      status = permissionFromAndroid({
        apiLevel: level,
        granted,
        asked: useNotifyLocal.getState().androidAsked,
      });
    }
  } catch {
    status = 'undetermined';
  }
  useNotifyLocal.getState().set({ permission: status });
  return status;
}

/** Shows the system dialog (after the priming card's "Turn on"). Registers the device when allowed. */
export async function askPermission(): Promise<PushPermission> {
  let status: PushPermission;
  try {
    if (Platform.OS === 'ios') status = permissionFromIos(await requestPermission(messaging()));
    else if (apiLevel() >= 33) {
      const result = await PermissionsAndroid.request(ANDROID_POST_NOTIFICATIONS);
      useNotifyLocal.getState().set({ androidAsked: true });
      status = result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
    } else status = 'granted';
  } catch {
    status = 'denied';
  }
  useNotifyLocal.getState().set({ permission: status });
  const pid = useAuthStore.getState().pid;
  if (status === 'granted' && pid) void registerDevice(pid);
  return status;
}

function deviceId(): string {
  const existing = useNotifyLocal.getState().deviceId;
  if (existing) return existing;
  const id = newId('devices');
  useNotifyLocal.getState().set({ deviceId: id });
  return id;
}

function writeToken(pid: string, token: string): void {
  const device = buildDevice(
    {
      token,
      platform: (Platform.OS === 'ios' ? 'ios' : 'android') as DevicePlatform,
      appVersion: Application.nativeApplicationVersion ?? null,
    },
    serverTimestamp(),
  );
  commit(setDoc(doc(db(), paths.device(pid, deviceId())), device), { label: 'Notifications' });
}

/** Saves this install's FCM token (only when notifications are allowed). */
export async function registerDevice(pid: string): Promise<void> {
  try {
    const token = await getToken(messaging());
    if (token) writeToken(pid, token);
  } catch {
    // No Play services / APNs yet: try again on the next app open.
  }
}

/** Sign-out: delete this install's device doc (while still signed in) and the FCM token. */
export async function unregisterDevice(): Promise<void> {
  const pid = useAuthStore.getState().pid;
  const id = useNotifyLocal.getState().deviceId;
  const work = (async () => {
    if (pid && id) await deleteDoc(doc(db(), paths.device(pid, id))).catch(() => undefined);
    await deleteToken(messaging()).catch(() => undefined);
  })();
  // Never hold sign-out for long (offline: the server drops the stale token later).
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 3000))]);
}

/** Opens what a tapped push points at, on the Inbox tab, and marks the row read (12.16). */
export function openFromPush(message: RemoteMessage | null): void {
  const parsed = pushTarget(message?.data as Record<string, unknown> | undefined);
  if (!parsed) return;
  if (parsed.inboxId) setRead(parsed.inboxId, true);
  // M3 daily summary: My Tasks when anything is due or overdue (the row knows; 12A.15).
  if (message?.data?.type === 'daily_summary' && parsed.inboxId) {
    void openDigest(parsed.inboxId);
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
  // Let the tab switch land before pushing the target on top.
  setTimeout(() => openInboxTarget(router as never, parsed.target), 50);
}

async function openDigest(inboxId: string): Promise<void> {
  const pid = useAuthStore.getState().pid;
  let meta: { dueToday?: number | null; overdue?: number | null } = {};
  try {
    if (pid)
      meta = ((await getDoc(doc(db(), paths.inboxItem(pid, inboxId)))).data()?.meta ??
        {}) as typeof meta;
  } catch {
    // Offline and not cached: fall back to the Inbox.
  }
  if (meta.dueToday || meta.overdue) {
    openInboxTarget(router as never, { kind: 'my-tasks' });
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
}

let backgroundSet = false;
/** Data-only messages in the background need a handler (display is done by the system). */
export function setBackgroundHandler(): void {
  if (backgroundSet) return;
  backgroundSet = true;
  try {
    setBackgroundMessageHandler(messaging(), async () => undefined);
  } catch {
    // Messaging not available in this build.
  }
}

/**
 * Push for the signed-in shell (called from use-signed-in-effects): channels, token when allowed,
 * token refresh, foreground haptic, taps (warm and cold start). Returns the cleanup.
 */
export function startPush(pid: string): () => void {
  const subs: (() => void)[] = [];
  let alive = true;
  try {
    createChannels([
      ...channelSpecs(NS.channels),
      // M3 daily summary: its own quiet channel (low importance, no sound; 12A.15).
      { id: DIGEST_CHANNEL, name: NS.digest.channel, importance: 2 },
    ]);
    const m = messaging();
    void readPermission().then((status) => {
      if (alive && status === 'granted') void registerDevice(pid);
    });
    subs.push(
      onTokenRefresh(m, (token) => {
        if (useNotifyLocal.getState().permission === 'granted') writeToken(pid, token);
      }),
    );
    subs.push(
      onMessage(m, () => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }),
    );
    subs.push(onNotificationOpenedApp(m, (message) => openFromPush(message)));
    void getInitialNotification(m)
      .then(async (message) => {
        if (!message || !alive) return;
        // Cold start: let the shell's entry redirect (last tab) land first.
        await whenUiHydrated();
        setTimeout(() => alive && openFromPush(message), 400);
      })
      .catch(() => undefined);
  } catch {
    // Messaging not available (tests, build without the module).
  }
  return () => {
    alive = false;
    subs.forEach((unsubscribe) => unsubscribe());
  };
}
