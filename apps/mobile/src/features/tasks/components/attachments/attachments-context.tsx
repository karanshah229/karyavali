import * as React from 'react';

import type { OutboxEntry } from '@/data/attachment-outbox';
import type { AttachmentDoc } from '@/data/attachments';

/**
 * The task's attachments for places deep in T3 (comment rows show their thumbnails; tapping one
 * opens T14). Provided by the task screen; without a provider the lists are empty.
 */
export type TaskAttachmentsValue = {
  attachments: readonly AttachmentDoc[];
  outbox: Readonly<Record<string, OutboxEntry>>;
  openViewer(attachmentId: string): void;
  openFile(attachment: AttachmentDoc): void;
};

const EMPTY: TaskAttachmentsValue = {
  attachments: [],
  outbox: {},
  openViewer: () => undefined,
  openFile: () => undefined,
};

export const TaskAttachmentsContext = React.createContext<TaskAttachmentsValue>(EMPTY);

export function useTaskAttachments(): TaskAttachmentsValue {
  return React.useContext(TaskAttachmentsContext);
}

/** The live attachments of one comment, in the comment's order (max 4). */
export function useCommentAttachments(ids: readonly string[] | null | undefined): AttachmentDoc[] {
  const { attachments } = useTaskAttachments();
  return React.useMemo(() => {
    if (!ids?.length) return [];
    const byId = new Map(attachments.map((a) => [a.id, a]));
    return ids.map((id) => byId.get(id)).filter((a): a is AttachmentDoc => !!a && !a.deletedAt);
  }, [ids, attachments]);
}
