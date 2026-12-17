import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';

import { buildDevice, paths } from '@karyavali/shared';

import { newId } from '@/data/mutations';
import { db, firebaseApp } from '@/lib/firebase/index.web';
import { registerServiceWorker } from '@/lib/web/service-worker';
import { useAuthStore } from '@/stores/auth';
import { whenUiHydrated } from '@/stores/ui';

import { openFromPush } from './push-open';
import { useNotifyLocal } from '../stores/notify-local';

import type { PushPermission } from '../domain/push-logic';

/**
 * Push in browsers: the same device docs and messages as phones, shown by public/sw.js (nothing
 * pops up while the app is in front). Browsers without push, such as Safari on iPhone before the
 * app is added to the Home Screen, report `granted` so the app never offers what cannot work.
 */
const supported = 'Notification' in window && 'PushManager' in window;

function permissionNow(): PushPermission {
  if (!supported) return 'granted';
  return Notification.permission === 'default' ? 'undetermined' : Notification.permission;
}

export async function readPermission(): Promise<PushPermission> {
  const status = permissionNow();
  useNotifyLocal.getState().set({ permission: status });
  return status;
}

/** Shows the browser's question (after the setup slide or priming card). */
export async function askPermission(): Promise<PushPermission> {
  if (supported) await Notification.requestPermission();
  const status = await readPermission();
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

/** Saves this browser's push token. */
export async function registerDevice(pid: string): Promise<void> {
  try {
    const worker = await registerServiceWorker();
    if (!worker || !(await isSupported())) return;
    await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(firebaseApp()), {
      serviceWorkerRegistration: worker,
    });
    if (!token) return;
    const device = buildDevice({ token, platform: 'web' }, serverTimestamp());
    // Not tracked as a pending write: it must not block signing out.
    await setDoc(doc(db(), paths.device(pid, deviceId())), device);
  } catch (error) {
    // Push service not reachable: tried again when the app opens next.
    console.warn('[karyavali] push is not available', error);
  }
}

/** Sign-out: this browser stops getting this account's notifications. */
export async function unregisterDevice(): Promise<void> {
  const pid = useAuthStore.getState().pid;
  const id = useNotifyLocal.getState().deviceId;
  const work = (async () => {
    if (pid && id) await deleteDoc(doc(db(), paths.device(pid, id))).catch(() => undefined);
    if (supported && Notification.permission === 'granted' && (await isSupported()))
      await deleteToken(getMessaging(firebaseApp())).catch(() => undefined);
  })();
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 3000))]);
}

export { openFromPush };

export function setBackgroundHandler(): void {}

/** Taken once at start: a notification clicked while no page was open (sw.js). */
const launchPush = (() => {
  const url = new URL(window.location.href);
  const value = url.searchParams.get('push');
  if (value === null) return null;
  url.searchParams.delete('push');
  window.history.replaceState(window.history.state, '', url);
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return null;
  }
})();
let launchPushOpened = false;

export function startPush(pid: string): () => void {
  let alive = true;
  if (supported && permissionNow() === 'granted') void registerDevice(pid);
  void readPermission();
  const onMessage = (event: MessageEvent) => {
    const message = event.data as { type?: string; data?: Record<string, unknown> } | null;
    if (message?.type === 'karyavali-push') openFromPush({ data: message.data });
  };
  navigator.serviceWorker?.addEventListener('message', onMessage);
  if (launchPush && !launchPushOpened) {
    launchPushOpened = true;
    // Let the shell's entry redirect (last tab) land first, as on phones.
    void whenUiHydrated().then(() =>
      setTimeout(() => alive && openFromPush({ data: launchPush }), 400),
    );
  }
  return () => {
    alive = false;
    navigator.serviceWorker?.removeEventListener('message', onMessage);
  };
}
