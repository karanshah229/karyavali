import { addDoc, collection, onSnapshot, serverTimestamp } from '@react-native-firebase/firestore';
import * as Contacts from 'expo-contacts/legacy';

import { paths, type ManualContact } from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { MATCH_BATCH_MAX, matchContacts } from '@/lib/firebase/callables';
import { defaultCountry } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';
import { trackWrite } from '@/stores/pending-writes';

import {
  buildEntries,
  matchInBatches,
  type DeviceContact,
  type ManualContactEntry,
  type MatchInfo,
} from '../domain/people';
import { useContactsStore, type ContactsPermission } from '../stores/contacts';

function toPermission(response: Contacts.ContactsPermissionResponse): ContactsPermission {
  const status =
    response.status === 'granted'
      ? 'granted'
      : response.status === 'denied'
        ? 'denied'
        : 'undetermined';
  return {
    status,
    canAskAgain: response.canAskAgain,
    limited: response.accessPrivileges === 'limited',
  };
}

/** Reads the permission without asking. */
export async function loadPermission(): Promise<ContactsPermission> {
  const permission = toPermission(await Contacts.getPermissionsAsync());
  useContactsStore.getState().set({ permission });
  return permission;
}

/** Shows the system prompt (only from "Allow contacts", never by itself). */
export async function requestPermission(): Promise<ContactsPermission> {
  const permission = toPermission(await Contacts.requestPermissionsAsync());
  useContactsStore.getState().set({ permission });
  if (permission.status === 'granted') void refreshContacts();
  return permission;
}

/** iOS limited access: "Choose more". */
export async function chooseMoreContacts(): Promise<void> {
  await Contacts.presentAccessPickerAsync();
  await refreshContacts();
}

async function readDeviceContacts(): Promise<DeviceContact[]> {
  const { data } = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
  });
  return data
    .filter((c) => (c.phoneNumbers?.length ?? 0) > 0)
    .map((c) => ({
      id: c.id ?? c.name,
      name: c.name ?? null,
      phones: (c.phoneNumbers ?? []).map((p) => ({
        number: p.number ?? null,
        digits: p.digits ?? null,
        label: p.label ?? null,
      })),
    }));
}

/** Current entries (device + manual), excluding the user's own number. */
export function currentEntries() {
  const { device, manual } = useContactsStore.getState();
  const own = useAuthStore.getState().user?.phoneNumber ?? null;
  return buildEntries(device, manual, defaultCountry().callingCode, own);
}

let matching: Promise<void> | null = null;

/** Checks every known number with matchContacts (in batches of the server cap) and caches it. */
export function matchAll(): Promise<void> {
  if (matching) return matching;
  matching = (async () => {
    const store = useContactsStore.getState();
    const phones = currentEntries().map((e) => e.phoneE164);
    if (phones.length === 0) {
      store.set({ matchStatus: 'idle' });
      return;
    }
    store.set({ matchStatus: 'checking' });
    const { matches, checked, error } = await matchInBatches(
      phones,
      matchContacts,
      MATCH_BATCH_MAX,
    );
    const next: Record<string, MatchInfo> = { ...useContactsStore.getState().matches };
    for (const phone of checked) delete next[phone];
    Object.assign(next, matches);
    useContactsStore.getState().set({
      matches: next,
      lastCheckedAt: error ? useContactsStore.getState().lastCheckedAt : Date.now(),
      matchStatus: error ? 'failed' : 'idle',
    });
  })().finally(() => {
    matching = null;
  });
  return matching;
}

/**
 * Re-reads the address book (when allowed) and re-matches. Runs on People open, on "Refresh
 * contacts", and on app open when access is granted.
 */
export async function refreshContacts(): Promise<void> {
  const permission = await loadPermission();
  if (permission.status === 'granted') {
    try {
      const device = await readDeviceContacts();
      useContactsStore.getState().set({ device, deviceLoaded: true });
    } catch {
      useContactsStore.getState().set({ deviceLoaded: true });
    }
  } else {
    useContactsStore.getState().set({ device: [], deviceLoaded: true });
  }
  await matchAll();
}

/** Keeps the store in sync with people/{pid}/contacts (private manual contacts). */
export function subscribeManualContacts(pid: string): () => void {
  return onSnapshot(
    collection(db(), `${paths.person(pid)}/contacts`),
    (snap) => {
      const manual: ManualContactEntry[] = snap.docs.map((d) => {
        const data = d.data() as ManualContact;
        return {
          id: d.id,
          name: data.name,
          phoneE164: data.phoneE164,
          numberLabel: data.numberLabel ?? null,
        };
      });
      useContactsStore.getState().set({ manual });
    },
    () => undefined,
  );
}

/**
 * Saves a manual contact (P4) and checks whether the number is on Karyavali. The write is
 * offline-first: the list updates at once from the local cache.
 */
export function addManualContact(pid: string, name: string, phoneE164: string): void {
  void trackWrite(
    addDoc(collection(db(), `${paths.person(pid)}/contacts`), {
      name: name.trim(),
      phoneE164,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  ).catch(() => undefined);
  void matchContacts([phoneE164])
    .then((result) => {
      const matches = { ...useContactsStore.getState().matches };
      for (const m of result) {
        matches[m.phoneE164] = {
          personId: m.personId,
          state: m.state,
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
        };
      }
      useContactsStore.getState().set({ matches });
    })
    .catch(() => undefined);
}
