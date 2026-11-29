import { create } from 'zustand';

/**
 * Count of this session's Firestore writes the server has not acknowledged yet. Firestore keeps
 * them in its offline queue; sign-out is blocked while any are pending (ux-spec F8, P1).
 */
type PendingWritesState = { count: number };

export const usePendingWrites = create<PendingWritesState>()(() => ({ count: 0 }));

/** Wraps a Firestore write promise (resolves on server ack) so it counts as pending until then. */
export function trackWrite<T>(write: Promise<T>): Promise<T> {
  usePendingWrites.setState((s) => ({ count: s.count + 1 }));
  const done = () => usePendingWrites.setState((s) => ({ count: Math.max(0, s.count - 1) }));
  return write.then(
    (value) => {
      done();
      return value;
    },
    (error: unknown) => {
      done();
      throw error;
    },
  );
}
