import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { COL, DEFAULT_ASSIGNEE_CREATOR } from '@karyavali/shared';
import { db } from '../lib/admin';
import { planProjectChanges } from '../tasks/integrity';
import { moveTasksOutOfColumn, removeTagFromTasks, retypeColumnTasks } from '../tasks/service';
import { writeProjectAuditEvents } from '../audit/service';
import { cardSourceChanged } from '../collab/plan';
import { refreshProjectCard } from '../collab/service';
import { valuesEqual } from '../lib/equality';
import { refreshMirrorsOfProject } from '../mirrors/service';
import { writeProjectTaskAccess } from '../presence/service';
import { MIRROR_PROJECT_FIELDS } from '@karyavali/shared';
import {
  clearFieldValues,
  fieldDefAuditDrafts,
  planFieldDefChanges,
  removedFieldRefs,
} from '../fields/service';
import { pauseRulesFor } from '../automation/service';

/**
 * Project settings writes that affect tasks:
 * - a deleted Status: its name is kept in `deletedColumns` (first, so task
 *   History can name it), then its tasks move to the target from
 *   `columnMoves` (or the fallback), attributed to the owner; `columnMoves`
 *   is cleared;
 * - a Status that changed type: its tasks get the new statusCategory;
 * - a deleted tag: kept in `deletedTags`, removed from every task.
 * M2: keeps projectCards/{projectId} in step (E13) and writes
 * `default_completion_changed` in the project History (E26); KD-41
 * `default_assignee_changed` too.
 * M3: members changed → presence access lists of every task (E55) and the
 * access of Linked tasks of its tasks (A46); name, colour, key, archived or
 * Statuses changed → those Linked tasks refresh (E49).
 * M4: custom field definitions: project History, the type backstop, values
 * cleared from every task when a field or option is deleted (History per
 * task, bulk origin); rules that use a deleted status, tag, field or option
 * pause (E66, E75).
 */
export const onProjectWrite = onDocumentWritten('projects/{projectId}', async (event) => {
  const { projectId } = event.params;
  const before = event.data?.before.data() ?? null;
  const after = event.data?.after.data() ?? null;
  const firestore = db();
  if (cardSourceChanged(before, after)) await refreshProjectCard(firestore, projectId);
  const membersChanged =
    !!after && !valuesEqual(before?.memberIds ?? null, after.memberIds ?? null);
  if (after && membersChanged) {
    const n = await writeProjectTaskAccess(
      firestore,
      projectId,
      Array.isArray(after.memberIds) ? (after.memberIds as string[]) : [],
    );
    logger.debug('task access lists', { projectId, n });
  }
  if (
    before &&
    after &&
    (membersChanged || MIRROR_PROJECT_FIELDS.some((f) => !valuesEqual(before[f], after[f])))
  ) {
    const n = await refreshMirrorsOfProject(firestore, projectId, after, event.id).catch(
      (err: unknown) => {
        logger.error('linked tasks refresh failed', { projectId, error: String(err) });
        return 0;
      },
    );
    if (n) logger.debug('linked tasks refreshed', { projectId, n });
  }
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
  await writeDefaultAssigneeEvent(event.id, projectId, before, after);
  await handleFieldDefs(event.id, projectId, before, after);
  const plan = planProjectChanges(before, after, FieldValue.delete());
  if (!plan.projectUpdate && plan.retyped.length === 0) return;
  if (plan.projectUpdate)
    await firestore.collection(COL.projects).doc(projectId).update(plan.projectUpdate);
  const actorId = typeof after?.lastModifiedBy === 'string' ? after.lastModifiedBy : '';
  // M4: rules that use a deleted status or tag pause first (12B.7 failures).
  if (plan.removed.length || plan.removedTags.length)
    await pauseRulesFor(
      firestore,
      projectId,
      {
        columns: plan.removed.map((r) => ({ id: r.id, name: r.name })),
        tags: plan.removedTags.map((t) => ({ id: t.id, name: t.name })),
      },
      event.id,
    ).catch((err: unknown) => {
      logger.error('pausing rules failed', { projectId, error: String(err) });
    });
  for (const r of plan.removed) {
    const n = await moveTasksOutOfColumn(firestore, projectId, r.id, r.movedTo, actorId, event.id);
    logger.info('status deleted', { projectId, columnId: r.id, movedTo: r.movedTo.id, tasks: n });
  }
  for (const col of plan.retyped) await retypeColumnTasks(firestore, projectId, col, event.id);
  for (const t of plan.removedTags)
    await removeTagFromTasks(firestore, projectId, t.id, actorId, event.id);
});

/**
 * KD-41: the Owner changed the Default assignee → project History. Not when syncMemberIds
 * cleared it because that person left (their "left" / "removed" entry says so).
 */
async function writeDefaultAssigneeEvent(
  eventId: string,
  projectId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Promise<void> {
  if (!before || !after) return;
  const old = (before.defaultAssignee as string | null | undefined) ?? null;
  const next = (after.defaultAssignee as string | null | undefined) ?? null;
  if (old === next) return;
  const members = Array.isArray(after.memberIds) ? (after.memberIds as string[]) : [];
  if (next === null && old !== null && old !== DEFAULT_ASSIGNEE_CREATOR && !members.includes(old))
    return;
  const by = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
  await writeProjectAuditEvents(
    db(),
    projectId,
    `${eventId}_assignee`,
    { actorId: by, actorKind: by ? 'user' : 'system' },
    [{ type: 'default_assignee_changed', field: 'defaultAssignee', old, new: next, meta: null }],
  );
}

/** M4 custom field definition changes (E63, E66). */
async function handleFieldDefs(
  eventId: string,
  projectId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Promise<void> {
  if (!before || !after || valuesEqual(before.fieldDefs ?? null, after.fieldDefs ?? null)) return;
  const firestore = db();
  const changes = planFieldDefChanges(before, after);
  if (changes.typeReverts.length) {
    const update: Record<string, unknown> = {};
    for (const r of changes.typeReverts) update[`fieldDefs.${r.id}.type`] = r.type;
    await firestore.collection(COL.projects).doc(projectId).update(update);
    logger.warn('field type change reverted', {
      projectId,
      fields: changes.typeReverts.map((r) => r.id),
    });
  }
  const by = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
  await writeProjectAuditEvents(
    firestore,
    projectId,
    `${eventId}_fields`,
    { actorId: by, actorKind: by ? 'user' : 'system' },
    fieldDefAuditDrafts(changes),
  );
  const removed = removedFieldRefs(changes);
  if (removed.fields?.length || removed.options?.length)
    await pauseRulesFor(firestore, projectId, removed, `${eventId}_fields`).catch(
      (err: unknown) => {
        logger.error('pausing rules failed', { projectId, error: String(err) });
      },
    );
  for (const f of changes.deleted) {
    const n = await clearFieldValues(firestore, {
      projectId,
      fieldId: f.id,
      def: f.def,
      actorId: by,
      eventKey: eventId,
    });
    logger.info('field deleted', { projectId, fieldId: f.id, tasks: n });
  }
  for (const o of changes.optionsDeleted) {
    const def = (after.fieldDefs as Record<string, unknown>)[o.fieldId] as Parameters<
      typeof clearFieldValues
    >[1]['def'];
    const n = await clearFieldValues(firestore, {
      projectId,
      fieldId: o.fieldId,
      def,
      option: o.option,
      actorId: by,
      eventKey: eventId,
    });
    logger.info('field option deleted', { projectId, fieldId: o.fieldId, tasks: n });
  }
}
