import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { diffRelation, resolveActor } from '../audit/diff';
import { taskAuditEntries } from '../audit/service';
import { db } from '../lib/admin';
import { retried } from '../lib/events';
import { anyDeleted, dropOrphan, settleRelation } from '../collab/deleted-relations';
import { mirrorRelation, recomputeBlockers, taskNaming } from '../collab/service';

/**
 * A relation doc written by a client on one task (projects/{p}/tasks/{t}/links/{id}):
 * 1. write the inverse on the other task (so both show it); when the other
 *    side already matches, this write is the Function's own echo;
 * 2. with it, History on both tasks, each phrased from its side;
 * 3. blockedByIds / openBlockerIds / openBlockerCount on this task (the echo does the other);
 * 4. KD-85: off again when one of the tasks is deleted (made or mirrored just after that).
 */
export const onRelationWrite = onDocumentWritten(
  { document: 'projects/{projectId}/tasks/{taskId}/links/{relationId}', retry: true },
  retried('onRelationWrite', async (event) => {
    const { projectId, taskId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const self = { projectId, taskId };
    if (!after) {
      // Hard deletes are Admin-only; nothing to mirror. KD-85: with its task gone, the other side goes
      // (with the task still there, the task's own event does it).
      if (!before) return;
      await dropOrphan(firestore, self, {
        projectId: String(before.otherProjectId),
        taskId: String(before.otherTaskId),
      });
      // This side can be the one that was dropped: a blocker that is gone doesn't count.
      if (before.type === 'blocked_by') await recomputeBlockers(firestore, self);
      return;
    }
    const other = { projectId: String(after.otherProjectId), taskId: String(after.otherTaskId) };

    const changed = await mirrorRelation(firestore, self, after, async () => {
      const [selfName, otherName] = await Promise.all([
        taskNaming(firestore, self),
        taskNaming(firestore, other),
      ]);
      const actor = resolveActor(before, after);
      const entries = (at: typeof self, id: string, named: typeof otherName, inverse: boolean) =>
        taskAuditEntries(
          firestore,
          at.projectId,
          at.taskId,
          id,
          actor,
          diffRelation(
            before,
            after,
            { ...(inverse ? self : other), title: named.title, shortId: named.shortId },
            inverse,
          ),
        );
      return [
        ...entries(self, event.id, otherName, false),
        ...entries(other, `${event.id}_inv`, selfName, true),
      ];
    });
    // Each side's own event (this one, and the echo of the write above) counts its blockers.
    // A delete that comes after this look settles its relations itself.
    if (after.deletedAt == null && (await anyDeleted(firestore, self, other)))
      await settleRelation(firestore, self, other);
    await recomputeBlockers(firestore, self);
    if (!changed) return;
    logger.debug('relation synced', {
      self,
      other,
      type: after.type as unknown,
      deleted: after.deletedAt != null,
    });
  }),
);
