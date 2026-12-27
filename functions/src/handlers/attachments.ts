import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { resolveActor } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import {
  attachmentObjects,
  clearCoverIf,
  deleteAttachmentFiles,
  diffAttachment,
} from '../attachments/service';
import { db } from '../lib/admin';
import { retried } from '../lib/events';
import { photoArrived, photoRemoved } from '../photos/service';
import { copiedByMove } from './tasks';
import { projectGoingById } from '../account/service';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * Attachment doc writes (M2b): History "attached {file}" / "removed the
 * attachment {file}"; on soft delete the Storage objects are removed and the
 * cover is cleared if it was this image. Never notified (16.3); attachments
 * in comments reach people through the comment.
 * KD-91: a photo that finishes someone's part of the task counts once it has arrived, and
 * deleting it opens that part again (photos/service.ts).
 */
export const onAttachmentWrite = onDocumentWritten(
  { document: 'projects/{projectId}/tasks/{taskId}/attachments/{attachmentId}', retry: true },
  retried('onAttachmentWrite', async (event) => {
    const { projectId, taskId, attachmentId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const actor = resolveActor(before, after, 'uploaderId');
    const taskRef = firestore.doc(`projects/${projectId}/tasks/${taskId}`);
    // M3: copied by moveTask (its History came along).
    if (!before && after && copiedByMove(await taskRef.get(), after.createdAt)) return;
    // KD-62: a copy that `undoMove` took back; it deleted the files itself.
    if (before?.moveUndone === true) return;
    // KD-36: removed with a project an account deletion is deleting: only the files go.
    if (before && !after && (await projectGoingById(firestore, projectId))) {
      await deleteAttachmentFiles(attachmentObjects(before));
      return;
    }
    await writeAuditEvents(
      firestore,
      projectId,
      taskId,
      event.id,
      actor,
      diffAttachment(attachmentId, before, after),
    );
    if (after && !isSet(before?.uploadedAt) && isSet(after.uploadedAt) && !isSet(after.deletedAt))
      await photoArrived(firestore, { projectId, taskId, attachmentId }, after);
    const deletedNow = !!before && !isSet(before.deletedAt) && (!after || isSet(after.deletedAt));
    if (deletedNow) {
      const cleared = await clearCoverIf(
        firestore,
        { projectId, taskId },
        attachmentId,
        actor.actorId,
      );
      await photoRemoved(firestore, { projectId, taskId, attachmentId }, actor.actorId);
      const n = await deleteAttachmentFiles(attachmentObjects(before));
      logger.debug('attachment deleted', { projectId, taskId, attachmentId, files: n, cleared });
    }
  }),
);
