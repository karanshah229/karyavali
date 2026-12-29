import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage, savesChangesOnly } from '@/lib/persist';

import type { DeviceContact, ManualContactEntry, MatchInfo } from '../domain/people';

export type ContactsPermission = {
  status: 'unknown' | 'undetermined' | 'granted' | 'denied';
  canAskAgain: boolean;
  /** iOS 18 limited access. */
  limited: boolean;
};

type ContactsState = {
  /** Who is on Karyavali, by E.164. Persisted: the offline P3 list shows the last check. */
  matches: Record<string, MatchInfo>;
  lastCheckedAt: number | null;
  /** "Names on the web app": null until the person chose (contacts allowed before it existed). */
  webNames: boolean | null;
  /** The list last saved for the web app (JSON), or null when none is saved. */
  sentNames: string | null;
  // Not persisted: address-book data is re-read from the phone each time.
  permission: ContactsPermission;
  device: DeviceContact[];
  deviceLoaded: boolean;
  manual: ManualContactEntry[];
  matchStatus: 'idle' | 'checking' | 'failed';
  /** Row to highlight (P4 "Show" on a duplicate number). */
  highlight: string | null;
  set(partial: Partial<Omit<ContactsState, 'set' | 'reset'>>): void;
  reset(): void;
};

const initial = {
  matches: {},
  lastCheckedAt: null,
  webNames: null,
  sentNames: null,
  permission: { status: 'unknown', canAskAgain: true, limited: false } as ContactsPermission,
  device: [],
  deviceLoaded: false,
  manual: [],
  matchStatus: 'idle' as const,
  highlight: null,
};

/**
 * Contacts and match cache. Persisted with AsyncStorage (see src/lib/persist.ts for why not MMKV);
 * only the match results are stored, never the address book.
 */
export const useContactsStore = create<ContactsState>()(
  persist(
    (set) => ({
      ...initial,
      set: (partial) => set(partial),
      reset: () => set(initial),
    }),
    {
      name: 'karyavali.contacts',
      // Most changes here are not saved ones (`matchStatus`, `device`); the cache can be large.
      storage: savesChangesOnly(persistStorage),
      partialize: (s) => ({
        matches: s.matches,
        lastCheckedAt: s.lastCheckedAt,
        webNames: s.webNames,
        sentNames: s.sentNames,
      }),
    },
  ),
);
