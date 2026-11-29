import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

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
      storage: persistStorage,
      partialize: (s) => ({ matches: s.matches, lastCheckedAt: s.lastCheckedAt }),
    },
  ),
);
