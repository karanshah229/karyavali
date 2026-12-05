import { logger } from 'firebase-functions';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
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
import {
  blockerStateChanged,
  parentsToRecount,
  planCommentNotifications,
  planCompletionResolution,
  taskAccessPeople,
} from '../collab/plan';
import {
  fanOutBlockers,
  recomputeSubtaskCounts,
  saveDeletedCommentText,
  syncTaskAccess,
} from '../collab/service';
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
 * 5. M2: completion resolution (complete but not Done -> first Done status),
 *    blocked tasks recomputed when this task's done/deleted state changes,
 *    parents' subtask counts, task-only access on the project card.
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
  let drafts = diffTask(before, after, { ...ctx, actorId: actor.actorId });
  if (plan?.cycle) drafts = drafts.filter((d) => d.field !== 'parentId');
  const updatedAt = after?.updatedAt as unknown;
  const sourceMs = updatedAt instanceof Timestamp ? updatedAt.toMillis() : null;
  await writeAuditEvents(firestore, projectId, taskId, event.id, actor, drafts, { sourceMs });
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

  if (!after || !plan) {
    await settleCollaboration(projectId, taskId, before, after);
    return;
  }
  // Completion resolution (E22), unless the column is being redirected anyway.
  let update = plan.update;
  if (!update?.columnId && projectSnap.exists) {
    const move = planCompletionResolution(before, after, projectInfo(projectData).columns);
    if (move)
      update = {
        ...(update ?? {}),
        ...move,
        serverNote: { code: 'completed_by_all', at: FieldValue.serverTimestamp() },
      };
  }
  if (update) await taskRef.update(update);
  // M2 derived state on other docs, once this task's own fields (responsibleIds) are written.
  await settleCollaboration(projectId, taskId, before, after);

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
async function settleCollaboration(
  projectId: string,
  taskId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Promise<void> {
  const firestore = db();
  if (blockerStateChanged(before, after)) {
    const n = await fanOutBlockers(firestore, { projectId, taskId });
    if (n) logger.debug('blockers recomputed', { projectId, taskId, n });
  }
  for (const parentId of parentsToRecount(before, after))
    if (parentId !== taskId) await recomputeSubtaskCounts(firestore, projectId, parentId);
  const people = taskAccessPeople(before, after);
  if (people.length) {
    const r = await syncTaskAccess(firestore, projectId, people);
    if (r.added.length || r.removed.length) logger.debug('task access', { projectId, ...r });
  }
}

/**
 * Comment writes: History on the parent task ("replied to {name}" needs the
 * parent comment's author), the deleted text kept for its author only, and
 * the M2b notification hook (no Inbox, no push in M2a: ux-spec E39).
 */
export const onCommentWrite = onDocumentWritten(
  'projects/{projectId}/tasks/{taskId}/comments/{commentId}',
  async (event) => {
    const { projectId, taskId, commentId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const taskRef = firestore
      .collection(COL.projects)
      .doc(projectId)
      .collection(COL.tasks)
      .doc(taskId);
    let parentAuthorId: string | null = null;
    const parentCommentId = (!before && after ? after.parentCommentId : null) as unknown;
    if (typeof parentCommentId === 'string' && parentCommentId) {
      const parent = await taskRef.collection(COL.comments).doc(parentCommentId).get();
      const a = parent.get('authorId') as unknown;
      parentAuthorId = typeof a === 'string' ? a : null;
    }
    const drafts = diffComment(commentId, before, after, parentAuthorId);
    await writeAuditEvents(
      firestore,
      projectId,
      taskId,
      event.id,
      resolveActor(before, after, 'authorId'),
      drafts,
    );
    const deletedNow = before && before.deletedAt == null && (!after || after.deletedAt != null);
    if (deletedNow && typeof before.authorId === 'string' && typeof before.body === 'string')
      await saveDeletedCommentText(
        firestore,
        before.authorId,
        { projectId, taskId, commentId },
        before.body,
      );

    if (!before && after && typeof after.authorId === 'string') {
      // M2b hook: hand this plan to the Inbox / push fan-out. Nothing is written in M2a.
      const task = (await taskRef.get()).data() ?? {};
      const plan = planCommentNotifications({
        authorId: after.authorId,
        assigneeIds: Array.isArray(task.assigneeIds) ? (task.assigneeIds as string[]) : [],
        creatorId: typeof task.creatorId === 'string' ? task.creatorId : null,
        mentionIds: Array.isArray(after.mentionIds) ? (after.mentionIds as string[]) : [],
        parentAuthorId,
        previousCommenterIds: [],
      });
      logger.debug('comment notification plan (M2b)', { projectId, taskId, commentId, ...plan });
    }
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
