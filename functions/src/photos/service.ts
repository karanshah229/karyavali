/** KD-91 Needs a photo: what an attachment that finishes a task does to it. */
import { logger } from 'firebase-functions';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { paths } from '@karyavali/shared';
import { storage } from '../lib/admin';
import { arrivedFor, reopenedFor } from './plan';

type Doc = Record<string, unknown>;
interface PhotoRef {
  projectId: string;
  taskId: string;
  attachmentId: string;
}

/**
 * The uploader's phone says the photo is there. If it is, their part of the task is done, as their
 * own change: onTaskWrite finishes the task, or asks its approver.
 */
export async function photoArrived(
  db: Firestore,
  ref: PhotoRef,
  attachment: Doc,
): Promise<boolean> {
  const taskRef = db.doc(paths.task(ref.projectId, ref.taskId));
  const task = (await taskRef.get()).data();
  if (!task || !arrivedFor(task, ref.attachmentId)) return false;
  if (!(await hasFile(attachment.storagePath))) {
    logger.warn('photo to finish is not there', { ...ref });
    return false;
  }
  return db.runTransaction(async (tx) => {
    const [now, att] = await tx.getAll(
      taskRef,
      db.doc(paths.attachment(ref.projectId, ref.taskId, ref.attachmentId)),
    );
    const data = now?.data();
    // Deleted, or the part taken back, since.
    if (!data || data.movedTo != null || !att?.exists || att.get('deletedAt') != null) return false;
    const personId = arrivedFor(data, ref.attachmentId);
    if (!personId) return false;
    tx.update(taskRef, {
      [`completion.doneBy.${personId}`]: FieldValue.serverTimestamp(),
      lastModifiedBy: personId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

/** The photo was deleted before the task was done: that person's part is open again. */
export async function photoRemoved(
  db: Firestore,
  ref: PhotoRef,
  actorId: string | null,
): Promise<boolean> {
  const taskRef = db.doc(paths.task(ref.projectId, ref.taskId));
  return db.runTransaction(async (tx) => {
    const task = (await tx.get(taskRef)).data();
    const personId = task && task.movedTo == null ? reopenedFor(task, ref.attachmentId) : null;
    if (!personId) return false;
    tx.update(taskRef, {
      [`completion.photos.${personId}`]: FieldValue.delete(),
      [`completion.doneBy.${personId}`]: FieldValue.delete(),
      ...(actorId ? { lastModifiedBy: actorId } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

async function hasFile(path: unknown): Promise<boolean> {
  if (typeof path !== 'string' || !path) return false;
  const file = storage().bucket().file(path);
  const [there] = await file.exists();
  if (!there) return false;
  const [meta] = await file.getMetadata();
  return Number(meta.size ?? 0) > 0;
}
