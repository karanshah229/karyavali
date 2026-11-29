import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { COL } from '@karyavali/shared';
import {
  diffComment,
  diffTask,
  needsNumber,
  resolveActor,
  subtaskDrafts,
  type DiffContext,
} from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { db } from '../lib/admin';
import { valuesEqual } from '../lib/equality';
import { assignTaskNumber } from '../projects/service';
import { planTaskFixes, projectInfo, type ParentInfo } from '../tasks/integrity';
import { cascadeDelete, cascadeRestore, updateChildAncestors } from '../tasks/service';
import { requirePid } from './people';

const TASK_PATH = 'projects/{projectId}/tasks/{taskId}';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * Every task write:
 * 1. History entries (actor = lastModifiedBy, enforced by rules) with Status
 *    and tag names from the project; "subtask added/removed" on parents.
 * 2. Derived fields: statusCategory from the Status (tasks in a deleted
 *    Status move to its replacement), ancestorIds from the parent chain
 *    (a cycle is reverted and flagged), responsibleIds, missing defaults.
 * 3. Cascades: soft delete / restore of descendants, ancestorIds of children.
 * 4. Short number on first sync.
 * The Function's own derived-field writes are not audited, so this settles.
 */
export const onTaskWrite = onDocumentWritten(TASK_PATH, async (event) => {
  const { projectId, taskId } = event.params;
  const before = event.data?.before.data() ?? null;
  const after = event.data?.after.data() ?? null;
  const firestore = db();
  const projectRef = firestore.collection(COL.projects).doc(projectId);
  const taskRef = projectRef.collection(COL.tasks).doc(taskId);

  const parentId = after && typeof after.parentId === 'string' ? after.parentId : null;
  const [projectSnap, parentSnap] = await Promise.all([
    projectRef.get(),
    parentId && parentId !== taskId
      ? projectRef.collection(COL.tasks).doc(parentId).get()
      : Promise.resolve(null),
  ]);
  const projectData = projectSnap.data() ?? null;
  const ctx: DiffContext = {
    ...projectInfo(projectData),
    tags: (projectData?.tags ?? {}) as DiffContext['tags'],
    deletedTags: (projectData?.deletedTags ?? {}) as DiffContext['deletedTags'],
  };
  const parent: ParentInfo | null = parentSnap
    ? {
        exists: parentSnap.exists,
        ancestorIds: Array.isArray(parentSnap.get('ancestorIds'))
          ? (parentSnap.get('ancestorIds') as string[])
          : [],
      }
    : null;

  const plan = after
    ? planTaskFixes(
        taskId,
        before,
        after,
        projectSnap.exists ? projectInfo(projectData) : null,
        parent,
        FieldValue.serverTimestamp(),
      )
    : null;

  // History. A rejected (cyclic) parent change is not recorded.
  const actor = resolveActor(before, after);
  let drafts = diffTask(before, after, ctx);
  if (plan?.cycle) drafts = drafts.filter((d) => d.field !== 'parentId');
  await writeAuditEvents(firestore, projectId, taskId, event.id, actor, drafts);
  if (!plan?.cycle) {
    const byParent = new Map<string, ReturnType<typeof subtaskDrafts>>();
    for (const p of subtaskDrafts(taskId, before, after))
      byParent.set(p.parentId, [...(byParent.get(p.parentId) ?? []), p]);
    for (const [pid, list] of byParent)
      await writeAuditEvents(
        firestore,
        projectId,
        pid,
        `${event.id}_sub_${taskId}`,
        actor,
        list.map((p) => p.draft),
      );
  }

  if (!after || !plan) return;
  if (plan.update) await taskRef.update(plan.update);

  // Cascades from the root of a delete / restore (not from cascaded writes).
  const actorId = actor.actorId ?? '';
  if (before && !isSet(before.deletedAt) && isSet(after.deletedAt) && !isSet(after.deletedWith)) {
    const n = await cascadeDelete(firestore, projectId, taskId, actorId);
    if (n) logger.debug('cascade delete', { projectId, taskId, n });
  }
  if (before && isSet(before.deletedAt) && !isSet(after.deletedAt) && !isSet(before.deletedWith)) {
    const n = await cascadeRestore(firestore, projectId, taskId, actorId);
    if (n) logger.debug('cascade restore', { projectId, taskId, n });
  }
  // Children follow once this task's own ancestorIds are settled.
  if (
    !plan.update?.ancestorIds &&
    before &&
    !valuesEqual(before.ancestorIds ?? [], after.ancestorIds ?? [])
  ) {
    await updateChildAncestors(firestore, projectId, taskId, plan.ancestorIds);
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
