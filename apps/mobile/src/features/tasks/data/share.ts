import { httpsCallable } from '@react-native-firebase/functions';
import * as React from 'react';
import { Linking } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { functions } from '@/lib/firebase';
import { persistStorage } from '@/lib/persist';

/**
 * T11 side effects: WhatsApp detection and the History record of a share (callable
 * `recordShare`, functions/src/handlers/tasks.ts). Sharing itself never waits for the network:
 * offline, the record is kept on the phone and sent later (12.6 "the History event syncs later").
 */

export type ShareRecord = { projectId: string; taskId: string; personIds: string[] };

/**
 * `recordShare` callable. The server takes `{projectId, taskId}` today; `personIds` (the people
 * WhatsApp was opened for) is sent for "shared this on WhatsApp with {names}" (TODO(backend)).
 */
export async function recordShare(record: ShareRecord): Promise<void> {
  const call = httpsCallable<ShareRecord, { ok: true }>(functions(), 'recordShare');
  await call(record);
}

type PendingShares = {
  pending: ShareRecord[];
  add(record: ShareRecord): void;
  remove(record: ShareRecord): void;
  reset(): void;
};

/** Share records not yet sent (offline or a failed call), persisted on this phone. */
export const usePendingShares = create<PendingShares>()(
  persist(
    (set) => ({
      pending: [],
      add: (record) => set((s) => ({ pending: [...s.pending, record].slice(-50) })),
      remove: (record) => set((s) => ({ pending: s.pending.filter((r) => r !== record) })),
      reset: () => set({ pending: [] }),
    }),
    { name: 'karyavali.pending-shares', storage: persistStorage },
  ),
);

/** Records a share in History; never throws (offline: queued for `flushPendingShares`). */
export function logShare(record: ShareRecord, send: typeof recordShare = recordShare): void {
  if (record.personIds.length === 0) return;
  send(record).catch(() => usePendingShares.getState().add(record));
}

/** Sends queued share records (call when the app comes online). */
export async function flushPendingShares(send: typeof recordShare = recordShare): Promise<void> {
  const { pending, remove } = usePendingShares.getState();
  for (const record of pending) {
    try {
      await send(record);
      remove(record);
    } catch (error) {
      // Refused for good (no access any more, bad input): drop it; network errors stay queued.
      const code = String((error as { code?: unknown }).code ?? '');
      if (/permission-denied|not-found|invalid-argument/.test(code)) remove(record);
    }
  }
}

/**
 * Is WhatsApp (or WhatsApp Business) installed? Needs the `whatsapp` query scheme on iOS and the
 * Android <queries> entries (plugins/with-whatsapp-queries.js). null while checking.
 */
export async function isWhatsAppInstalled(): Promise<boolean> {
  try {
    return await Linking.canOpenURL('whatsapp://send');
  } catch {
    return false;
  }
}

export function useWhatsAppInstalled(): boolean | null {
  const [installed, setInstalled] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let active = true;
    void isWhatsAppInstalled().then((v) => active && setInstalled(v));
    return () => {
      active = false;
    };
  }, []);
  return installed;
}
