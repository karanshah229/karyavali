import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { COL } from '@karyavali/shared';
import { db } from '../lib/admin';
import { planProjectChanges } from '../tasks/integrity';
import { moveTasksOutOfColumn, removeTagFromTasks, retypeColumnTasks } from '../tasks/service';
import { writeProjectAuditEvents } from '../audit/service';
import { cardSourceChanged } from '../collab/plan';
import { refreshProjectCard } from '../collab/service';

/**
 * Project settings writes that affect tasks:
 * - a deleted Status: its name is kept in `deletedColumns` (first, so task
 *   History can name it), then its tasks move to the target from
 *   `columnMoves` (or the fallback), attributed to the owner; `columnMoves`
 *   is cleared;
 * - a Status that changed type: its tasks get the new statusCategory;
 * - a deleted tag: kept in `deletedTags`, removed from every task.
 * M2: keeps projectCards/{projectId} in step (E13) and writes
 * `default_completion_changed` in the project History (E26).
 */
export const onProjectWrite = onDocumentWritten('projects/{projectId}', async (event) => {
  const { projectId } = event.params;
  const before = event.data?.before.data() ?? null;
  const after = event.data?.after.data() ?? null;
  const firestore = db();
  if (cardSourceChanged(before, after)) await refreshProjectCard(firestore, projectId);
  if (before && after && before.defaultCompletionMode !== after.defaultCompletionMode) {
    const by = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
    await writeProjectAuditEvents(
      firestore,
      projectId,
      event.id,
      { actorId: by, actorKind: by ? 'user' : 'system' },
      [
        {
          type: 'default_completion_changed',
          field: 'defaultCompletionMode',
          old: before.defaultCompletionMode ?? null,
          new: after.defaultCompletionMode ?? null,
          meta: null,
        },
      ],
    );
  }
  const plan = planProjectChanges(before, after, FieldValue.delete());
  if (!plan.projectUpdate && plan.retyped.length === 0) return;
  if (plan.projectUpdate)
    await firestore.collection(COL.projects).doc(projectId).update(plan.projectUpdate);
  const actorId = typeof after?.lastModifiedBy === 'string' ? after.lastModifiedBy : '';
  for (const r of plan.removed) {
    const n = await moveTasksOutOfColumn(firestore, projectId, r.id, r.movedTo, actorId);
    logger.info('status deleted', { projectId, columnId: r.id, movedTo: r.movedTo.id, tasks: n });
  }
  for (const col of plan.retyped) await retypeColumnTasks(firestore, projectId, col);
  for (const t of plan.removedTags) await removeTagFromTasks(firestore, projectId, t.id, actorId);
});
