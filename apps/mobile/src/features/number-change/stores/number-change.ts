import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import { changeKey, enqueueChanges, type NumberChange, type SlotSnapshot } from '../domain/detect';

/**
 * P8 queue and the remembered contact slots (F9). Persisted per install; cleared on sign-out.
 * `pendingMoves` are "Move my tasks" confirmations made offline, sent when back online.
 */
type NumberChangeState = {
  snapshot: SlotSnapshot;
  queue: NumberChange[];
  handled: Record<string, true>;
  pendingMoves: NumberChange[];
  setSnapshot(snapshot: SlotSnapshot): void;
  add(changes: NumberChange[]): void;
  /** Opens P8 for one change now (Inbox row tap), ahead of the queue. */
  open(change: NumberChange): void;
  /** Done with the first change in the queue (confirmed or decided later). */
  finish(change: NumberChange, handled: boolean): void;
  queueMove(change: NumberChange): void;
  clearMove(change: NumberChange): void;
  reset(): void;
};

const initial = { snapshot: {}, queue: [], handled: {}, pendingMoves: [] };

export const useNumberChange = create<NumberChangeState>()(
  persist(
    (set) => ({
      ...initial,
      setSnapshot: (snapshot) => set({ snapshot }),
      add: (changes) => set((s) => ({ queue: enqueueChanges(s.queue, changes, s.handled) })),
      open: (change) =>
        set((s) => ({
          queue: [change, ...s.queue.filter((q) => changeKey(q) !== changeKey(change))],
        })),
      finish: (change, handled) =>
        set((s) => ({
          queue: s.queue.filter((q) => changeKey(q) !== changeKey(change)),
          handled: handled ? { ...s.handled, [changeKey(change)]: true } : s.handled,
        })),
      queueMove: (change) =>
        set((s) => ({
          pendingMoves: [
            ...s.pendingMoves.filter((q) => changeKey(q) !== changeKey(change)),
            change,
          ],
        })),
      clearMove: (change) =>
        set((s) => ({
          pendingMoves: s.pendingMoves.filter((q) => changeKey(q) !== changeKey(change)),
        })),
      reset: () => set(initial),
    }),
    {
      name: 'karyavali.number-change',
      storage: persistStorage,
      partialize: (s) => ({
        snapshot: s.snapshot,
        queue: s.queue,
        handled: s.handled,
        pendingMoves: s.pendingMoves,
      }),
    },
  ),
);
