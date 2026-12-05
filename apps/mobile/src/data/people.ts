import * as React from 'react';
import { create } from 'zustand';

import { paths, type PeoplePublic, type PersonState, type TimestampLike } from '@karyavali/shared';

/**
 * Public profiles (peoplePublic/{personId}) of people the UI shows: members, assignees, History
 * actors. One shared listener per person, reference-counted across screens, so a facepile and the
 * Members screen showing the same person cost one listener.
 */

export type PublicPerson = {
  personId: string;
  state: PersonState;
  displayName: string | null;
  avatarUrl: string | null;
  phoneMasked: string;
};

type PeopleState = {
  people: Record<string, PublicPerson>;
  put(person: PublicPerson): void;
};

export const usePeopleStore = create<PeopleState>()((set) => ({
  people: {},
  put: (person) => set((s) => ({ people: { ...s.people, [person.personId]: person } })),
}));

type Entry = { count: number; unsubscribe: () => void };
const listeners = new Map<string, Entry>();

function retain(personId: string): void {
  const existing = listeners.get(personId);
  if (existing) {
    existing.count += 1;
    return;
  }
  const entry: Entry = { count: 1, unsubscribe: () => undefined };
  listeners.set(personId, entry);
  // Firestore is required on first use, so screens (and tests) that show no people never load the
  // native module. A failure leaves the person unnamed (fallbacks apply) instead of crashing.
  try {
    /* eslint-disable @typescript-eslint/no-require-imports -- lazy native modules, see above. */
    const { doc, onSnapshot } =
      require('@react-native-firebase/firestore') as typeof import('@react-native-firebase/firestore');
    const { db } = require('@/lib/firebase') as typeof import('@/lib/firebase');
    /* eslint-enable @typescript-eslint/no-require-imports */
    entry.unsubscribe = onSnapshot(
      doc(db(), paths.personPublic(personId)),
      (snap) => {
        const data = snap.data() as Partial<PeoplePublic<TimestampLike>> | undefined;
        if (!data) return;
        usePeopleStore.getState().put({
          personId,
          state: data.state === 'active' ? 'active' : 'dormant',
          displayName: data.displayName ?? null,
          avatarUrl: data.avatarUrl ?? null,
          phoneMasked: data.phoneMasked ?? '',
        });
      },
      () => undefined,
    );
  } catch {
    // Native module unavailable (unit tests without Firebase mocks).
  }
}
function release(personId: string): void {
  const existing = listeners.get(personId);
  if (!existing) return;
  existing.count -= 1;
  if (existing.count <= 0) {
    existing.unsubscribe();
    listeners.delete(personId);
  }
}

/** Number of live peoplePublic listeners (tests). */
export function peopleListenerCount(): number {
  return listeners.size;
}

/** Keeps the public profiles of `personIds` live while mounted; returns them by id. */
export function usePublicPeople(personIds: readonly string[]): Record<string, PublicPerson> {
  const key = [...new Set(personIds.filter(Boolean))].sort().join('|');
  React.useEffect(() => {
    if (!key) return;
    const ids = key.split('|');
    ids.forEach(retain);
    return () => ids.forEach(release);
  }, [key]);
  return usePeopleStore((s) => s.people);
}
