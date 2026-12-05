import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { CommentDoc } from '@/data/collab-mappers';
import { persistStorage } from '@/lib/persist';

import type { ComposerState } from '../domain/comment-view';

/**
 * Composer state per task (ux-spec 12.4.7): the draft is kept on the device until sent
 * (persisted); the reply/edit context is not.
 */

export type ComposerContext =
  | { kind: 'reply'; comment: Pick<CommentDoc, 'id' | 'parentCommentId' | 'authorId'> }
  | {
      kind: 'edit';
      comment: Pick<CommentDoc, 'id' | 'authorId' | 'deletedAt' | 'body'>;
      before: ComposerState;
    };

type State = {
  drafts: Record<string, ComposerState>;
  contexts: Record<string, ComposerContext | null>;
  /** Body of the last comment sent per task, to give it back if the server refuses it. */
  lastSent: Record<string, string>;
  setDraft(taskKey: string, draft: ComposerState): void;
  setContext(taskKey: string, context: ComposerContext | null): void;
  setLastSent(taskKey: string, body: string): void;
  clear(taskKey: string): void;
};

const EMPTY: ComposerState = { text: '', mentions: [] };

export const useCommentDrafts = create<State>()(
  persist(
    (set) => ({
      drafts: {},
      contexts: {},
      lastSent: {},
      setDraft: (k, draft) => set((s) => ({ drafts: { ...s.drafts, [k]: draft } })),
      setContext: (k, context) => set((s) => ({ contexts: { ...s.contexts, [k]: context } })),
      setLastSent: (k, body) => set((s) => ({ lastSent: { ...s.lastSent, [k]: body } })),
      clear: (k) =>
        set((s) => {
          const drafts = { ...s.drafts };
          delete drafts[k];
          return { drafts, contexts: { ...s.contexts, [k]: null } };
        }),
    }),
    {
      name: 'karyavali.comment-drafts',
      storage: persistStorage,
      partialize: (s) => ({ drafts: s.drafts }),
    },
  ),
);

export const draftKey = (projectId: string, taskId: string) => `${projectId}/${taskId}`;

export function useDraft(key: string): ComposerState {
  return useCommentDrafts((s) => s.drafts[key] ?? EMPTY);
}

export function useComposerContext(key: string): ComposerContext | null {
  return useCommentDrafts((s) => s.contexts[key] ?? null);
}
