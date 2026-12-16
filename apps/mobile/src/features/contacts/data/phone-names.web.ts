import { collection, onSnapshot } from 'firebase/firestore';

import { COL, mergePhoneContacts, paths } from '@karyavali/shared';

import { millis } from '@/data/mappers';
import { db } from '@/lib/firebase/index.web';

import { useContactsStore } from '../stores/contacts';

import type { PersonEntry } from '../domain/people';

export function syncPhoneNames(_entries: readonly PersonEntry[]): void {}

export async function removePhoneNames(): Promise<void> {}

/**
 * The names this person's phones saved (phone-names.ts), used as this browser's address book, so
 * names, the people picker and WhatsApp numbers work as on the phone.
 */
export function subscribePhoneNames(pid: string, onNames: () => void): () => void {
  return onSnapshot(
    collection(db(), `${paths.person(pid)}/${COL.phoneContacts}`),
    (snap) => {
      const people = mergePhoneContacts(
        snap.docs.map((d) => ({
          people: d.data().people,
          updatedAtMs: millis(d.data().updatedAt ?? null),
        })),
      );
      useContactsStore.getState().set({
        device: people.map(({ name, phoneE164 }) => ({
          id: phoneE164,
          name,
          phones: [{ number: phoneE164 }],
        })),
        deviceLoaded: true,
      });
      onNames();
    },
    () => undefined,
  );
}
