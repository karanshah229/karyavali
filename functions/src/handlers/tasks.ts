import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  COL,
  cleanSharePersonIds,
  inheritedIdsOf,
  invalidFieldKeys,
  MIRROR_SOURCE_FIELDS,
  writeOriginOf,
  type FieldDef,
  type ServerWriteStamp,
  SHARE_MAX_PEOPLE,
  type HistoryMeta,
  type RecordShareRequest,
} from '@karyavali/shared';
import {
  diffComment,
  diffTask,
  MIRROR_SYSTEM_TYPES,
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
import { cascadeDelete, cascadeRestore, updateChildren } from '../tasks/service';
import {
  blockerStateChanged,
  parentsToRecount,
  planCompletionResolution,
  taskAccessPeople,
} from '../collab/plan';
import { attachmentNames } from '../attachments/service';
import { bulkChangeOf, storeBulkPart } from '../notify/bulk';
import { notifyAddedMentions, notifyNewComment, notifyTaskWrite } from '../notify/triggers';
import {
  fanOutBlockers,
  recomputeSubtaskCounts,
  saveDeletedCommentText,
  syncTaskAccess,
} from '../collab/service';
import { requirePid } from './people';
import { handleMirrorWrite, liveMirrorAdders, refreshMirrorsOf } from '../mirrors/service';
import { accessChanged, writeTaskAccess } from '../presence/service';
import { shouldSpawnRepeat, spawnNextRepeat } from '../tasks/recurrence';
import { linkCopy } from '../tasks/copy';
import { runRulesForWrite } from '../automation/service';
import type { Actor, AuditDraft } from '../audit/diff';
import { projectGoing } from '../account/service';

/**
 * A bulk action writes a hundred tasks in one go, and an instance that runs out of memory loses every
 * event it was working on: tasks without a number, people not told (seen on karyavali-dev, 256 MiB).
 */
const TASK_WRITE_OPTIONS = {
  document: 'projects/{projectId}/tasks/{taskId}',
  memory: '1GiB',
  concurrency: 40,
} as const;

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * Every task write:
 * 1. History entries (actor = lastModifiedBy, enforced by rules) with Status
 *    and tag names from the project; "subtask added/removed" on parents.
 * 2. Derived fields: statusCategory from the Status (tasks in a deleted
 *    Status move to its replacement), ancestorIds from the parent chain
 *    (a cycle is reverted and flagged), inheritedIds (KD-77), responsibleIds,
 *    missing defaults.
 * 3. Cascades: soft delete / restore of descendants, ancestorIds and
 *    inheritedIds of children.
 * 4. Short number on first sync.
 * 5. M2: completion resolution (complete but not Done -> first Done status),
 *    blocked tasks recomputed when this task's done/deleted state changes,
 *    parents' subtask counts, task-only access on the project card.
 * The Function's own derived-field writes are not audited, so this settles.
 */
export const onTaskWrite = onDocumentWritten(TASK_WRITE_OPTIONS, async (event) => {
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
  const memberIds = Array.isArray(projectData?.memberIds)
    ? (projectData.memberIds as string[])
    : [];
  const ctx: DiffContext = {
    ...projectInfo(projectData),
    tags: (projectData?.tags ?? {}) as DiffContext['tags'],
    deletedTags: (projectData?.deletedTags ?? {}) as DiffContext['deletedTags'],
    fieldDefs: (projectData?.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>,
  };
  const parent: ParentInfo | null = parentSnap
    ? {
        exists: parentSnap.exists,
        ancestorIds: Array.isArray(parentSnap.get('ancestorIds'))
          ? (parentSnap.get('ancestorIds') as string[])
          : [],
        assigneeIds: (parentSnap.get('assigneeIds') ?? []) as string[],
        inheritedIds: (parentSnap.get('inheritedIds') ?? []) as string[],
      }
    : null;

  // KD-36: a hard delete inside a project an account deletion is removing writes no History
  // (it would outlive the project); presence access goes, the rest is done by deleteAccount.
  if (!after && projectGoing(projectData)) {
    await writeTaskAccess(projectId, taskId, null, memberIds);
    return;
  }

  // M3: Linked tasks (mirrors) have their own flow.
  if ((after ?? before)?.kind === 'mirror') {
    const actor = resolveActor(before, after);
    const drafts = diffTask(before, after, { ...ctx, actorId: actor.actorId });
    const system = drafts.filter((d) => MIRROR_SYSTEM_TYPES.includes(d.type));
    const user = drafts.filter((d) => !MIRROR_SYSTEM_TYPES.includes(d.type));
    await writeAuditEvents(firestore, projectId, taskId, event.id, actor, user);
    await writeAuditEvents(
      firestore,
      projectId,
      taskId,
      `${event.id}_sys`,
      { actorId: null, actorKind: 'system' },
      system,
    );
    if (accessChanged(before, after)) await writeTaskAccess(projectId, taskId, after, memberIds);
    await handleMirrorWrite(firestore, {
      eventId: event.id,
      projectId,
      taskId,
      before,
      after,
      project: projectData,
    });
    // KD-48: placing a Linked task notifies no one, but the bulk change counts it.
    const bulk = await bulkChangeOf(firestore, before, after, actor.actorId);
    if (bulk) await storeBulkPart(firestore, bulk, { projectId, taskId, events: [] });
    return;
  }
  // M3: a tombstone left by moveTask: drop presence access and task-only access here.
  if (after && isSet(after.movedTo)) {
    if (!before || !isSet(before.movedTo)) {
      await writeTaskAccess(projectId, taskId, null, memberIds);
      await settleCollaboration(projectId, taskId, before, after);
    }
    return;
  }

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
  // M4: a rule's write is recorded once as "Automation "{rule}"" (E74).
  const origin = writeOriginOf(before, after);
  const ruleStamp = origin === 'rule' ? (after?.serverWrite as ServerWriteStamp) : null;
  const personActor = resolveActor(before, after);
  const actor: Actor = ruleStamp
    ? { actorId: ruleStamp.ruleId ?? null, actorKind: 'automation' }
    : personActor;
  let drafts = diffTask(before, after, { ...ctx, actorId: personActor.actorId });
  if (ruleStamp) drafts = withAutomationMeta(drafts, ruleStamp);
  if (plan?.cycle) drafts = drafts.filter((d) => d.field !== 'parentId');
  drafts = await withCoverNames(projectId, taskId, drafts);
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
    if (!after) await writeTaskAccess(projectId, taskId, null, memberIds);
    return;
  }
  const linkedAdders =
    before &&
    !valuesEqual(before.columnId, after.columnId) &&
    typeof after.mirrorCount === 'number' &&
    after.mirrorCount > 0
      ? await liveMirrorAdders(firestore, { projectId, taskId }).catch(() => [])
      : [];
  // KD-48: part of a bulk change of this person: stored, and sent once for all its tasks.
  const bulk =
    origin === 'person' ? await bulkChangeOf(firestore, before, after, actor.actorId) : null;
  // M2b: Inbox and push (assigned, unassigned, status moved, completed).
  await notifyTaskWrite(firestore, {
    eventId: event.id,
    projectId,
    taskId,
    before,
    after,
    project: projectData,
    // A rule's change notifies as the person's would; that person counts as the actor (E76).
    actorId: ruleStamp ? (ruleStamp.causeActorId ?? null) : actor.actorId,
    linkedAdderIds: linkedAdders,
    rule: ruleStamp ? { ruleId: ruleStamp.ruleId ?? '', ruleName: ruleStamp.ruleName ?? '' } : null,
    bulk,
  }).catch((err: unknown) => {
    logger.error('task notifications failed', { projectId, taskId, error: String(err) });
  });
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
  // KD-56: what the server adds to a rule's write is not a person's change, so it starts no rules.
  if (update && ruleStamp)
    update = {
      ...update,
      serverWrite: {
        kind: 'system',
        id: `rule_follow_up_${event.id}`.slice(0, 300),
        reason: 'rule_follow_up',
      } satisfies ServerWriteStamp,
    };
  if (update) await taskRef.update(update);
  // M4 backstop (E64): values of deleted fields, or of the wrong shape, are dropped.
  if (after.kind !== 'mirror' && after.fields && typeof after.fields === 'object') {
    // Values of a just-deleted field or option are left to the clean-up in onProjectWrite,
    // which records History for each task (E66).
    const values = after.fields as Record<string, unknown>;
    const bad = invalidFieldKeys(ctx.fieldDefs, values).filter((k) => {
      const d = ctx.fieldDefs?.[k];
      if (!d) return true;
      if (d.deletedAt != null) return false;
      return !(d.type === 'select' && typeof values[k] === 'string');
    });
    if (bad.length) {
      const drop: Record<string, unknown> = {
        serverWrite: {
          kind: 'system',
          id: `field_backstop_${event.id}`.slice(0, 300),
          reason: 'field_backstop',
        } satisfies ServerWriteStamp,
      };
      for (const k of bad) drop[`fields.${k}`] = FieldValue.delete();
      await taskRef.update(drop);
    }
  }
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
  // Children follow: once this task's own ancestorIds are settled, and whenever the people
  // assigned to it or above it change (KD-77).
  if (
    before &&
    ((!plan.update?.ancestorIds &&
      !valuesEqual(before.ancestorIds ?? [], after.ancestorIds ?? [])) ||
      !valuesEqual(inheritedIdsOf(before), inheritedIdsOf(after)))
  ) {
    await updateChildren(firestore, projectId, taskId);
  }

  if (needsNumber(after)) {
    const n = await assignTaskNumber(firestore, projectId, taskId);
    if (n !== null) logger.debug('task numbered', { projectId, taskId, number: n });
  }

  // M3 ------------------------------------------------------------------
  if (accessChanged(before, after)) await writeTaskAccess(projectId, taskId, after, memberIds);
  // Make a copy: the Clones pair and "created this as a copy" History (after the number).
  if (!before && isSet(after.copyOf) && !isSet(after.movedFrom))
    await linkCopy(firestore, {
      eventId: event.id,
      copy: { projectId, taskId },
      copyData: after,
      actorId: actor.actorId,
    }).catch((err: unknown) => {
      logger.error('copy relations failed', { projectId, taskId, error: String(err) });
    });
  // A repeating task was completed: create the next one once.
  if (shouldSpawnRepeat(before, after))
    await spawnNextRepeat(firestore, {
      eventId: event.id,
      projectId,
      taskId,
      after,
      project: projectData,
      actorId: actor.actorId,
    });
  // Its Linked tasks elsewhere: refresh, stop or resume.
  if (before && mirrorRelevantChange(before, after) && hasLinkedTasks(before, after))
    await refreshMirrorsOf(firestore, {
      source: { projectId, taskId },
      sourceData: (await taskRef.get()).data() ?? null,
      sourceProject: projectData,
      actorId: personActor.actorId,
      eventKey: event.id,
    });

  // M4: automation rules, last (a person's change to one task only; E73).
  await runRulesForWrite(firestore, {
    eventId: event.id,
    projectId,
    taskId,
    before,
    after,
    project: projectData,
  }).catch((err: unknown) => {
    logger.error('rules failed', { projectId, taskId, error: String(err) });
  });
});

/** Add the rule and the change that started it to every entry of a rule's write (E74). */
function withAutomationMeta(drafts: AuditDraft[], stamp: ServerWriteStamp): AuditDraft[] {
  const extra = {
    ruleName: stamp.ruleName ?? null,
    causeActorId: stamp.causeActorId ?? null,
    causeEventId: stamp.causeEventId ?? null,
    causeType: stamp.causeType ?? null,
    causeStatusName: stamp.causeStatusName ?? null,
  };
  return drafts.map((d) => ({ ...d, meta: { ...(d.meta ?? {}), ...extra } }));
}

/** Fields whose change refreshes this task's Linked tasks (shared fields and access). */
function mirrorRelevantChange(before: Record<string, unknown>, after: Record<string, unknown>) {
  return [...MIRROR_SOURCE_FIELDS, 'assigneeIds', 'responsibleIds'].some(
    (f) => !valuesEqual(before[f], after[f]),
  );
}

function hasLinkedTasks(before: Record<string, unknown>, after: Record<string, unknown>) {
  const n = (d: Record<string, unknown>) =>
    typeof d.mirrorTotal === 'number'
      ? d.mirrorTotal
      : typeof d.mirrorCount === 'number'
        ? d.mirrorCount
        : 0;
  return n(before) > 0 || n(after) > 0;
}
/**
 * A subcollection doc created by moveTask (copied with its original
 * createdAt, before the task's movedFrom.at): its History is already copied.
 */
export async function copiedByMove(
  taskRef: DocumentReference,
  createdAt: unknown,
): Promise<boolean> {
  if (!(createdAt instanceof Timestamp)) return false;
  const task = await taskRef.get();
  const at = task.get('movedFrom.at') as unknown;
  return at instanceof Timestamp && createdAt.toMillis() <= at.toMillis();
}

/** Cover History names the files ("set {file} as the cover"). */
async function withCoverNames(
  projectId: string,
  taskId: string,
  drafts: ReturnType<typeof diffTask>,
): Promise<ReturnType<typeof diffTask>> {
  const cover = drafts.find((d) => d.field === 'coverAttachmentId');
  if (!cover) return drafts;
  const ids = [cover.old, cover.new].map((v) => (typeof v === 'string' ? v : null));
  const names = await attachmentNames(db(), { projectId, taskId }, ids);
  const meta = {
    ...(cover.meta ?? {}),
    oldName: ids[0] ? (names.get(ids[0]) ?? null) : null,
    newName: ids[1] ? (names.get(ids[1]) ?? null) : null,
  };
  return drafts.map((d) => (d === cover ? { ...d, meta } : d));
}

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
 * (M2b) Inbox and push: mentioned, replied, commented per decision #7, plus
 * newly added mentions on an edit.
 */
export const onCommentWrite = onDocumentWritten(
  'projects/{projectId}/tasks/{taskId}/comments/{commentId}',
  async (event) => {
    const { projectId, taskId, commentId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    // Hard deletes are server-only (moveTask clears the old path): nothing to record.
    if (!after) return;
    const taskRef = firestore
      .collection(COL.projects)
      .doc(projectId)
      .collection(COL.tasks)
      .doc(taskId);
    if (!before && (await copiedByMove(taskRef, after.createdAt))) return;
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

    try {
      if (!before && after && typeof after.authorId === 'string')
        await notifyNewComment(firestore, {
          eventId: event.id,
          projectId,
          taskId,
          commentId,
          comment: after,
          parentAuthorId,
        });
      const edited = drafts.find((d) => d.type === 'comment_edited');
      const added = (edited?.meta?.addedMentionIds ?? []) as string[];
      if (after && edited && added.length)
        await notifyAddedMentions(firestore, {
          eventId: event.id,
          projectId,
          taskId,
          commentId,
          comment: after,
          addedMentionIds: added,
        });
    } catch (err) {
      logger.error('comment notifications failed', {
        projectId,
        taskId,
        commentId,
        error: String(err),
      });
    }
  },
);

/**
 * Record "shared this on WhatsApp with {names}" in a task's History (clients
 * cannot write audit). Request: RecordShareRequest (packages/shared history.ts).
 */
export const recordShare = onCall(async (request) => {
  const pid = requirePid(request);
  const data = request.data as Partial<Record<keyof RecordShareRequest, unknown>> | null;
  const projectId = data?.projectId;
  const taskId = data?.taskId;
  const valid = (v: unknown): v is string =>
    typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
  if (!valid(projectId) || !valid(taskId))
    throw new HttpsError('invalid-argument', 'projectId and taskId are required');
  const personIds = cleanSharePersonIds(data?.personIds);
  if (!personIds)
    throw new HttpsError('invalid-argument', `personIds: up to ${SHARE_MAX_PEOPLE} person ids`);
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
  const inherited = (task.get('inheritedIds') ?? []) as unknown[];
  if (![memberIds, responsible, assignees, inherited].some((ids) => ids.includes(pid))) {
    throw new HttpsError('permission-denied', 'No access to this task');
  }
  await writeAuditEvents(
    firestore,
    projectId,
    taskId,
    `share_${Date.now()}_${pid}`,
    { actorId: pid, actorKind: 'user' },
    [
      {
        type: 'shared_whatsapp',
        field: null,
        old: null,
        new: null,
        meta: { channel: 'whatsapp', personIds } satisfies HistoryMeta['shared_whatsapp'],
      },
    ],
  );
  return { ok: true };
});
