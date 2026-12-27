import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/**
 * Attachment uploads still to do (ux-spec 12.4.5 "Waiting to upload"). The attachment doc is
 * written first (offline-first, Firestore queues it); the files wait here, persisted, until the
 * phone is online and the doc is on the server. The engine lives in `attachments.ts`.
 *
 * Local files are copies in the app's document folder (they survive restarts and cache clean-up)
 * and are deleted once uploaded or removed.
 */
export type OutboxEntryState = 'waiting' | 'uploading' | 'failed';

export type OutboxEntry = {
  id: string;
  projectId: string;
  taskId: string;
  commentId: string | null;
  /** KD-91: the photo someone finishes a task with; the server is told when it is there. */
  finishes?: boolean;
  name: string;
  mime: string;
  size: number;
  fileUri: string;
  thumbUri: string | null;
  state: OutboxEntryState;
  /** 0..1 of the file upload (the thumbnail goes first and is small). */
  progress: number;
  attempts: number;
  createdAt: number;
};

type OutboxStore = {
  entries: Record<string, OutboxEntry>;
  add(entry: Omit<OutboxEntry, 'state' | 'progress' | 'attempts' | 'createdAt'>): void;
  patch(id: string, patch: Partial<OutboxEntry>): void;
  remove(id: string): void;
  reset(): void;
};

export const useAttachmentOutbox = create<OutboxStore>()(
  persist(
    (set) => ({
      entries: {},
      add: (entry) =>
        set((s) => ({
          entries: {
            ...s.entries,
            [entry.id]: {
              ...entry,
              state: 'waiting',
              progress: 0,
              attempts: 0,
              createdAt: Date.now(),
            },
          },
        })),
      patch: (id, patch) =>
        set((s) => {
          const current = s.entries[id];
          if (!current) return s;
          return { entries: { ...s.entries, [id]: { ...current, ...patch } } };
        }),
      remove: (id) =>
        set((s) => {
          if (!s.entries[id]) return s;
          const next = { ...s.entries };
          delete next[id];
          return { entries: next };
        }),
      reset: () => set({ entries: {} }),
    }),
    {
      name: 'karyavali.attachment-outbox',
      storage: persistStorage,
      version: 1,
      // An upload cut off by a restart starts again from "waiting".
      merge: (persisted, current) => {
        const stored = (persisted as Partial<OutboxStore> | undefined)?.entries ?? {};
        const entries: Record<string, OutboxEntry> = {};
        for (const [id, e] of Object.entries(stored))
          entries[id] = e.state === 'uploading' ? { ...e, state: 'waiting', progress: 0 } : e;
        return { ...current, entries };
      },
      partialize: (s) => ({ entries: s.entries }),
    },
  ),
);

/** Entries of one task, oldest first. */
export function outboxForTask(entries: Record<string, OutboxEntry>, taskId: string): OutboxEntry[] {
  return Object.values(entries)
    .filter((e) => e.taskId === taskId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Outbox transitions; invalid ones keep the state (pure, so the engine's rules are tested). */
export type OutboxEvent = 'start' | 'progress' | 'fail' | 'retry' | 'offline';

export function nextOutboxState(state: OutboxEntryState, event: OutboxEvent): OutboxEntryState {
  switch (event) {
    case 'start':
      return state === 'waiting' ? 'uploading' : state;
    case 'progress':
      return state;
    case 'fail':
      return state === 'uploading' ? 'failed' : state;
    case 'retry':
      return state === 'failed' ? 'waiting' : state;
    case 'offline':
      return state === 'uploading' ? 'waiting' : state;
  }
}

/**
 * Upload errors worth retrying by themselves: no network, or the attachment doc not on the server
 * yet (storage rules read it; right after an offline create the first try is refused).
 */
export function isTransientUploadError(code: string | null | undefined, attempt: number): boolean {
  if (!code) return attempt < 3;
  if (/canceled|cancelled/.test(code)) return false;
  if (/unauthorized|permission/.test(code)) return attempt < 3;
  if (/retry-limit|network|unknown|unavailable/.test(code)) return true;
  return false;
}
