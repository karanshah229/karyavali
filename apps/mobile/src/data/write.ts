import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { trackWrite } from '@/stores/pending-writes';

import { guardUntilSaved } from './local-save';

/**
 * Offline-first writes (ux-spec §4, F8). Firestore applies a write to the local cache at once and
 * resolves the promise only when the server acknowledges it, which never happens while offline.
 * So the UI never awaits a write: `commit()` starts it, counts it as pending (sign-out guard) and
 * records a rejection (rules said no, e.g. access removed while offline) in `useWriteErrors`.
 */

export type WriteError = {
  id: string;
  /** What the user tried, e.g. "Move task". For the P1 sync row and the detail error row. */
  label: string;
  projectId: string | null;
  taskId: string | null;
  code: string;
  at: number;
};

type WriteErrorsState = {
  errors: WriteError[];
  dismiss(id: string): void;
  clear(): void;
};

export const useWriteErrors = create<WriteErrorsState>()((set) => ({
  errors: [],
  dismiss: (id) => set((s) => ({ errors: s.errors.filter((e) => e.id !== id) })),
  clear: () => set({ errors: [] }),
}));

let seq = 0;

export type CommitContext = { label: string; projectId?: string | null; taskId?: string | null };

/** Fire-and-forget a Firestore write. Never throws; failures land in `useWriteErrors`. */
export function commit(write: Promise<unknown>, context: CommitContext): void {
  guardUntilSaved();
  trackWrite(write).catch((error: unknown) => {
    const code =
      typeof error === 'object' && error && 'code' in error
        ? String((error as { code: unknown }).code)
        : 'unknown';
    seq += 1;
    useWriteErrors.setState((s) => ({
      errors: [
        ...s.errors,
        {
          id: `${Date.now()}-${seq}`,
          label: context.label,
          projectId: context.projectId ?? null,
          taskId: context.taskId ?? null,
          code,
          at: Date.now(),
        },
      ],
    }));
  });
}

/** Errors for one task (T3 "Couldn't save your changes" row, card "Not saved"). */
export function useTaskWriteErrors(taskId: string | null | undefined): WriteError[] {
  return useWriteErrors(
    useShallow((s) => (taskId ? s.errors.filter((e) => e.taskId === taskId) : EMPTY)),
  );
}

const EMPTY: WriteError[] = [];
