import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { COL } from '@karyavali/shared';
import {
  diffComment,
  diffTask,
  needsNumber,
  resolveActor,
  responsibleIdsUpdate,
} from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { db } from '../lib/admin';
import { assignTaskNumber } from '../projects/service';
import { requirePid } from './people';

const TASK_PATH = 'projects/{projectId}/tasks/{taskId}';

/**
 * Every task write: History entries (actor = lastModifiedBy, enforced by
 * rules), short number on first sync, responsibleIds upkeep. The Function's
 * own writes (number, responsibleIds) are not audited, so this settles after
 * at most one extra run.
 */
export const onTaskWrite = onDocumentWritten(TASK_PATH, async (event) => {
  const { projectId, taskId } = event.params;
  const before = event.data?.before.data() ?? null;
  const after = event.data?.after.data() ?? null;
  const firestore = db();

  const drafts = diffTask(before, after);
  await writeAuditEvents(
    firestore,
    projectId,
    taskId,
    event.id,
    resolveActor(before, after),
    drafts,
  );

  const responsibleIds = responsibleIdsUpdate(after);
  if (responsibleIds) {
    await firestore
      .collection(COL.projects)
      .doc(projectId)
      .collection(COL.tasks)
      .doc(taskId)
      .update({ responsibleIds });
  }
  if (needsNumber(after)) {
    const n = await assignTaskNumber(firestore, projectId, taskId);
    if (n !== null) logger.debug('task numbered', { projectId, taskId, number: n });
  }
});

/** Comment writes become History entries on the parent task. */
export const onCommentWrite = onDocumentWritten(
  'projects/{projectId}/tasks/{taskId}/comments/{commentId}',
  async (event) => {
    const { projectId, taskId, commentId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const drafts = diffComment(commentId, before, after);
    await writeAuditEvents(
      db(),
      projectId,
      taskId,
      event.id,
      resolveActor(before, after, 'authorId'),
      drafts,
    );
  },
);

/** Record "Shared on WhatsApp" in a task's History (clients cannot write audit). */
export const recordShare = onCall(async (request) => {
  const pid = requirePid(request);
  const data = request.data as { projectId?: unknown; taskId?: unknown } | null;
  const projectId = data?.projectId;
  const taskId = data?.taskId;
  const valid = (v: unknown): v is string =>
    typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
  if (!valid(projectId) || !valid(taskId))
    throw new HttpsError('invalid-argument', 'projectId and taskId are required');
  const firestore = db();
  const projectRef = firestore.collection(COL.projects).doc(projectId);
  const [project, task] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.tasks).doc(taskId).get(),
  ]);
  if (!project.exists || !task.exists) throw new HttpsError('not-found', 'Task not found');
  const memberIds = (project.get('memberIds') ?? []) as unknown[];
  const responsible = (task.get('responsibleIds') ?? []) as unknown[];
  const assignees = (task.get('assigneeIds') ?? []) as unknown[];
  if (!memberIds.includes(pid) && !responsible.includes(pid) && !assignees.includes(pid)) {
    throw new HttpsError('permission-denied', 'No access to this task');
  }
  await writeAuditEvents(
    firestore,
    projectId,
    taskId,
    `share_${Date.now()}_${pid}`,
    { actorId: pid, actorKind: 'user' },
    [{ type: 'shared_whatsapp', field: null, old: null, new: null, meta: { channel: 'whatsapp' } }],
  );
  return { ok: true };
});
