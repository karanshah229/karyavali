import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { diffRelation, resolveActor } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { db } from '../lib/admin';
import { mirrorRelation, recomputeBlockers, taskNaming } from '../collab/service';

/**
 * A relation doc written by a client on one task (projects/{p}/tasks/{t}/links/{id}):
 * 1. write the inverse on the other task (so both show it); when the other
 *    side already matches, this write is the Function's own echo: stop;
 * 2. History on both tasks, each phrased from its side;
 * 3. blockedByIds / openBlockerIds / openBlockerCount on both tasks.
 */
export const onRelationWrite = onDocumentWritten(
  'projects/{projectId}/tasks/{taskId}/links/{relationId}',
  async (event) => {
    const { projectId, taskId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    if (!after) return; // hard deletes are Admin-only; nothing to mirror
    const firestore = db();
    const self = { projectId, taskId };
    const other = { projectId: String(after.otherProjectId), taskId: String(after.otherTaskId) };

    const changed = await mirrorRelation(firestore, self, after);
    if (!changed) return;

    const [selfName, otherName] = await Promise.all([
      taskNaming(firestore, self),
      taskNaming(firestore, other),
    ]);
    const actor = resolveActor(before, after);
    await writeAuditEvents(
      firestore,
      projectId,
      taskId,
      event.id,
      actor,
      diffRelation(before, after, { ...other, title: otherName.title, shortId: otherName.shortId }),
    );
    if (otherName.exists)
      await writeAuditEvents(
        firestore,
        other.projectId,
        other.taskId,
        `${event.id}_inv`,
        actor,
        diffRelation(
          before,
          after,
          { ...self, title: selfName.title, shortId: selfName.shortId },
          true,
        ),
      );
    await Promise.all([recomputeBlockers(firestore, self), recomputeBlockers(firestore, other)]);
    logger.debug('relation synced', {
      self,
      other,
      type: after.type as unknown,
      deleted: after.deletedAt != null,
    });
  },
);
