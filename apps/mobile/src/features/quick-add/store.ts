import { create } from 'zustand';

import type { Priority } from '@karyavali/shared';

/** Where quick add was opened from (ux-spec T2): a project (and status), or anywhere. */
export type QuickAddContext = { projectId?: string; columnId?: string };

export type QuickAddDraft = {
  title: string;
  notes: string;
  /** Chips keep their values across a run of tasks. */
  projectId: string | null;
  columnId: string | null;
  dueMs: number | null;
  priority: Priority | null;
  tagIds: string[];
};

type QuickAddState = {
  open: boolean;
  context: QuickAddContext;
  /** Drafts per context, kept when the sheet is dismissed (no "Discard?" alert). */
  drafts: Record<string, QuickAddDraft>;
  /** Tasks added since the sheet opened ("2 added"). */
  added: number;
  openWith(context: QuickAddContext): void;
  close(): void;
  saveDraft(key: string, draft: QuickAddDraft): void;
  countAdded(): void;
  reset(): void;
};

export function contextKey(context: QuickAddContext): string {
  return context.projectId ? `${context.projectId}/${context.columnId ?? ''}` : 'anywhere';
}

export const useQuickAdd = create<QuickAddState>()((set) => ({
  open: false,
  context: {},
  drafts: {},
  added: 0,
  openWith: (context) => set({ open: true, context, added: 0 }),
  close: () => set({ open: false }),
  saveDraft: (key, draft) => set((s) => ({ drafts: { ...s.drafts, [key]: draft } })),
  countAdded: () => set((s) => ({ added: s.added + 1 })),
  reset: () => set({ open: false, context: {}, drafts: {}, added: 0 }),
}));

/**
 * Opens T2 Quick add. No `projectId` → the Personal project (Default project setting comes later),
 * with a Project chip. `projectId` without `columnId` → the first Not started status.
 */
export function openQuickAdd(context: QuickAddContext = {}): void {
  useQuickAdd.getState().openWith(context);
}
