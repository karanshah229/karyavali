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
  add(...records: ShareRecord[]): void;
  remove(...records: ShareRecord[]): void;
  reset(): void;
};

/** Share records not yet sent (offline or a failed call), persisted on this phone. */
export const usePendingShares = create<PendingShares>()(
  persist(
    (set) => ({
      pending: [],
      // No limit: one share of many tasks (KD-89) must not push out what still waits.
      add: (...records) => set((s) => ({ pending: [...s.pending, ...records] })),
      remove: (...records) =>
        set((s) => ({ pending: s.pending.filter((r) => !records.includes(r)) })),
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

/**
 * Records a share of several tasks (KD-89), one record per task. They are queued before they are
 * sent, so closing the app half way loses none.
 */
export function logShares(
  records: readonly ShareRecord[],
  send: typeof recordShare = recordShare,
): void {
  const some = records.filter((r) => r.personIds.length > 0);
  if (some.length === 0) return;
  usePendingShares.getState().add(...some);
  void flushPendingShares(send);
}

/** How many records are sent at the same time. */
const FLUSH_AT_ONCE = 10;
let flushing: Promise<void> | null = null;
let flushAgain = false;

/**
 * Sends queued share records (after a share of several tasks, and when the app comes online). One
 * run at a time, so no record is sent twice; a call meanwhile adds another run at the end.
 */
export function flushPendingShares(send: typeof recordShare = recordShare): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = (async () => {
    do {
      flushAgain = false;
      await flushOnce(send);
    } while (flushAgain);
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function flushOnce(send: typeof recordShare): Promise<void> {
  const { pending, remove } = usePendingShares.getState();
  for (let i = 0; i < pending.length; i += FLUSH_AT_ONCE) {
    const group = pending.slice(i, i + FLUSH_AT_ONCE);
    const settled = await Promise.all(
      group.map((record) =>
        send(record).then(
          () => true,
          // Refused for good (no access any more, bad input): drop it; network errors stay queued.
          (error: unknown) =>
            /permission-denied|not-found|invalid-argument/.test(
              String((error as { code?: unknown }).code ?? ''),
            ),
        ),
      ),
    );
    const finished = group.filter((_, n) => settled[n]);
    if (finished.length > 0) remove(...finished);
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
