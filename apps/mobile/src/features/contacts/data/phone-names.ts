import { deleteDoc, doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';

import { buildPhoneContacts, paths } from '@karyavali/shared';

import { newId } from '@/data/mutations';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { useContactsStore } from '../stores/contacts';

import type { PersonEntry } from '../domain/people';

/**
 * Contact names for the web app, which cannot read an address book. When the person allows it
 * ("Names on the web app"), this phone saves the names of contacts who are on Karyavali, and only
 * those, to people/{pid}/phoneContacts/{deviceId}. Turning it or contacts off deletes the doc. These
 * writes are not tracked as pending: the person made no change, so they never block signing out.
 */
function deviceDoc(pid: string) {
  let id = useNotifyLocal.getState().deviceId;
  if (!id) {
    id = newId('devices');
    useNotifyLocal.getState().set({ deviceId: id });
  }
  return doc(db(), paths.phoneContacts(pid, id));
}

/** Writes the list when it changed, or removes it when it is no longer allowed. */
export function syncPhoneNames(entries: readonly PersonEntry[]): void {
  const pid = useAuthStore.getState().pid;
  const { webNames, sentNames, permission, matches, set } = useContactsStore.getState();
  if (!pid) return;
  if (!webNames || permission.status !== 'granted') {
    if (sentNames === null) return;
    set({ sentNames: null });
    void deleteDoc(deviceDoc(pid)).catch(() => undefined);
    return;
  }
  const names = buildPhoneContacts(
    entries.flatMap((e) =>
      e.source === 'device' && e.localName && matches[e.phoneE164]
        ? [{ name: e.localName, phoneE164: e.phoneE164 }]
        : [],
    ),
    serverTimestamp(),
  );
  const key = JSON.stringify(names.people);
  if (key === sentNames) return;
  set({ sentNames: key });
  void setDoc(deviceDoc(pid), names).catch(() =>
    useContactsStore.getState().set({ sentNames: null }),
  );
}

/** Sign-out: this phone's names leave the account with it. */
export async function removePhoneNames(): Promise<void> {
  const pid = useAuthStore.getState().pid;
  if (pid && useContactsStore.getState().sentNames !== null)
    await deleteDoc(deviceDoc(pid)).catch(() => undefined);
}

/** Phones read their own address book; only the web app listens (phone-names.web.ts). */
export function subscribePhoneNames(_pid: string, _onNames: () => void): () => void {
  return () => undefined;
}
