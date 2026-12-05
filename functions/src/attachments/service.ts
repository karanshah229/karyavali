/**
 * Attachment side effects (M2b): History drafts, Storage cleanup on delete,
 * and clearing the cover when its image is deleted. Thumbnails are made on
 * the phone (ux-spec E30): no image processing runs here.
 */
import { logger } from 'firebase-functions';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { COL, type AttachmentHistoryMeta } from '@karyavali/shared';
import type { AuditDraft, DocData } from '../audit/diff';
import { storage } from '../lib/admin';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export function attachmentMeta(attachmentId: string, doc: DocData): AttachmentHistoryMeta {
  return {
    attachmentId,
    name: str(doc.name),
    mime: str(doc.mime),
    size: typeof doc.size === 'number' ? doc.size : null,
    commentId: str(doc.commentId),
  };
}

/** History for an attachment doc write: added on create, removed on soft delete. */
export function diffAttachment(
  attachmentId: string,
  before: DocData | null,
  after: DocData | null,
): AuditDraft[] {
  if (!before && after && !isSet(after.deletedAt))
    return [
      {
        type: 'attachment_added',
        field: 'attachments',
        old: null,
        new: attachmentId,
        meta: { ...attachmentMeta(attachmentId, after) },
      },
    ];
  if (before && after && !isSet(before.deletedAt) && isSet(after.deletedAt))
    return [
      {
        type: 'attachment_removed',
        field: 'attachments',
        old: attachmentId,
        new: null,
        meta: { ...attachmentMeta(attachmentId, after) },
      },
    ];
  return [];
}

/** Storage objects of an attachment (file and thumbnail). */
export function attachmentObjects(doc: DocData): string[] {
  return [str(doc.storagePath), str(doc.thumbPath)].filter((p): p is string => !!p);
}

/** Delete the files (missing ones are fine: the upload may never have finished). */
export async function deleteAttachmentFiles(paths: readonly string[]): Promise<number> {
  if (paths.length === 0) return 0;
  let n = 0;
  for (const p of paths) {
    try {
      await storage().bucket().file(p).delete({ ignoreNotFound: true });
      n++;
    } catch (err) {
      logger.warn('attachment file delete failed', { path: p, error: String(err) });
    }
  }
  return n;
}

/** The deleted image was the cover: clear it (credited to the deleter; History "removed the cover"). */
export async function clearCoverIf(
  db: Firestore,
  ref: { projectId: string; taskId: string },
  attachmentId: string,
  actorId: string | null,
): Promise<boolean> {
  const taskRef = db
    .collection(COL.projects)
    .doc(ref.projectId)
    .collection(COL.tasks)
    .doc(ref.taskId);
  return db.runTransaction(async (tx) => {
    const task = await tx.get(taskRef);
    if (!task.exists || task.get('coverAttachmentId') !== attachmentId) return false;
    tx.update(taskRef, {
      coverAttachmentId: null,
      ...(actorId ? { lastModifiedBy: actorId } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

/** File names of attachments, for the cover History entry. */
export async function attachmentNames(
  db: Firestore,
  ref: { projectId: string; taskId: string },
  ids: readonly (string | null)[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, string | null>();
  if (unique.length === 0) return out;
  const col = db
    .collection(COL.projects)
    .doc(ref.projectId)
    .collection(COL.tasks)
    .doc(ref.taskId)
    .collection(COL.attachments);
  const snaps = await db.getAll(...unique.map((id) => col.doc(id)));
  for (const s of snaps) out.set(s.id, str(s.get('name')));
  return out;
}
