import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
} from 'firebase-admin/firestore';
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
  type Recurrence,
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
import { retried, Steps } from '../lib/events';
import { valuesEqual } from '../lib/equality';
import { assignTaskNumber, syncMemberIds } from '../projects/service';
import { planTaskFixes, projectInfo, type ParentInfo, type ProjectInfo } from '../tasks/integrity';
import { cascadeDelete, cascadeRestore, updateChildren } from '../tasks/service';
import {
  blockerStateChanged,
  parentsToRecount,
  planCompletionResolution,
  newlyAssigned,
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
import { addTaskPeople } from '../collab/task-people';
import { dropOrphansOf, settleRelationsOf } from '../collab/deleted-relations';
import {
  approvalOf,
  completionOf,
  leavesTypeAlone,
  refusedFinish,
  reopenedComplete,
  waitingForOf,
} from '../approval/plan';
import { photoFixes } from '../photos/plan';
import { requirePid } from './people';
import { handleMirrorWrite, liveMirrorAdders, refreshMirrorsOf } from '../mirrors/service';
import { accessChanged, refreshTaskAccess, writeTaskAccess } from '../presence/service';
import {
  endRepeat,
  repeatsHaveNoDueDate,
  shouldSpawnRepeat,
  spawnNextRepeat,
} from '../tasks/recurrence';
import { endsHere, planRepeatFixes, repeatOf } from '../tasks/repeat-plan';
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
  retry: true,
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
 *    relations go off with a deleted task and come back with it (KD-85),
 *    blocked tasks recomputed when this task's done/deleted state changes,
 *    parents' subtask counts, task-only access on the project card; people newly assigned are in
 *    the project with own tasks only (KD-103).
 * The Function's own derived-field writes are not audited, so this settles.
 *
 * KD-48: an event that fails comes again, up to an hour later (lib/events). So History, Inbox
 * rows, the next repeat and rule runs have ids made of the event (or of what they create) and are
 * written once, and everything else is worked out from the documents as they are now, never
 * written from the event: a late event must not undo a newer change.
 */
export const onTaskWrite = onDocumentWritten(
  TASK_WRITE_OPTIONS,
  retried('onTaskWrite', handleTaskWrite),
);

async function handleTaskWrite(event: TaskEvent): Promise<void> {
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
  let projectData = projectSnap.data() ?? null;
  // KD-94: the first approver named here: note who can't approve, before anyone is asked.
  if (
    projectData &&
    !projectData.cannotApprove &&
    typeof after?.approver === 'string' &&
    after.approver !== before?.approver &&
    (await syncMemberIds(firestore, projectId))
  )
    projectData = (await projectRef.get()).data() ?? projectData;
  const memberIds = Array.isArray(projectData?.memberIds)
    ? (projectData.memberIds as string[])
    : [];
  const ctx: DiffContext = {
    ...projectInfo(projectData),
    tags: (projectData?.tags ?? {}) as DiffContext['tags'],
    deletedTags: (projectData?.deletedTags ?? {}) as DiffContext['deletedTags'],
    fieldDefs: (projectData?.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>,
    approval: approvalOf(projectData),
  };
  const parent = parentSnap ? parentInfo(parentSnap) : null;

  // KD-85: gone for good, also with its whole project: nothing on other tasks may point to it. A
  // moved task took its relations along. Thrown at the end, so that the rest is done first.
  const orphans = new Steps({ projectId, taskId, eventId: event.id });
  if (!after && before && !isSet(before.movedTo) && before.kind !== 'mirror')
    await orphans.run('relations', () => dropOrphansOf(firestore, { projectId, taskId }));

  // KD-36: a hard delete inside a project an account deletion is removing writes no History
  // (it would outlive the project); presence access goes, the rest is done by deleteAccount.
  // The same for an event that comes after its project is gone.
  if (!projectSnap.exists || (!after && projectGoing(projectData))) {
    await writeTaskAccess(projectId, taskId, null, memberIds);
    orphans.finish();
    return;
  }

  const steps = new Steps({ projectId, taskId, eventId: event.id });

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
    await steps.run('presence', async () => {
      if (accessChanged(before, after))
        await refreshTaskAccess(firestore, projectId, taskId, memberIds);
    });
    await steps.run('linked task', () =>
      handleMirrorWrite(firestore, {
        eventId: event.id,
        projectId,
        taskId,
        before,
        after,
        project: projectData,
      }),
    );
    // KD-48: placing a Linked task notifies no one, but the bulk change counts it.
    await steps.run('notifications', async () => {
      const bulk = await bulkChangeOf(firestore, before, after, actor.actorId);
      if (bulk) await storeBulkPart(firestore, bulk, { projectId, taskId, events: [] });
    });
    steps.finish();
    return;
  }
  // M3: a tombstone left by moveTask: drop presence access and task-only access here.
  if (after && isSet(after.movedTo)) {
    if (!before || !isSet(before.movedTo)) {
      await refreshTaskAccess(firestore, projectId, taskId, memberIds);
      await settleCollaboration(projectId, taskId, before, after);
    }
    return;
  }

  const project = projectSnap.exists ? projectInfo(projectData) : null;
  const plan = after
    ? planTaskFixes(taskId, before, after, project, parent, FieldValue.serverTimestamp())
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
  // KD-94: moved into Done by someone who can't: put back below, so it never happened.
  const refused = project ? refusedFinish(before, after, project, approvalOf(projectData)) : null;
  // A new one is there all the same, only not done.
  const seen = refused && !before ? { ...after, ...refused } : after;
  if (refused) drafts = drafts.filter((d) => d.type !== 'status_moved');
  const updatedAt = after?.updatedAt as unknown;
  const sourceMs = updatedAt instanceof Timestamp ? updatedAt.toMillis() : null;
  await steps.run('history', async () => {
    const named = await withCoverNames(projectId, taskId, drafts);
    await writeAuditEvents(firestore, projectId, taskId, event.id, actor, named, { sourceMs });
    if (plan?.cycle) return;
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
  });

  if (!after || !plan) {
    await steps.run('collaboration', () => settleCollaboration(projectId, taskId, before, after));
    await steps.run('presence', () => refreshTaskAccess(firestore, projectId, taskId, memberIds));
    steps.finish();
    orphans.finish();
    return;
  }
  // M2b: Inbox and push (assigned, unassigned, status moved, completed).
  await steps.run('notifications', async () => {
    if (refused && before) return;
    const linkedAdderIds =
      before &&
      !valuesEqual(before.columnId, after.columnId) &&
      typeof after.mirrorCount === 'number' &&
      after.mirrorCount > 0
        ? await liveMirrorAdders(firestore, { projectId, taskId })
        : [];
    // KD-48: part of a bulk change of this person: stored, and sent once for all its tasks.
    const bulk =
      origin === 'person' ? await bulkChangeOf(firestore, before, after, actor.actorId) : null;
    await notifyTaskWrite(firestore, {
      eventId: event.id,
      projectId,
      taskId,
      before,
      after: seen ?? after,
      project: projectData,
      // A rule's change notifies as the person's would; that person counts as the actor (E76).
      actorId: ruleStamp ? (ruleStamp.causeActorId ?? null) : actor.actorId,
      linkedAdderIds,
      rule: ruleStamp
        ? { ruleId: ruleStamp.ruleId ?? '', ruleName: ruleStamp.ruleName ?? '' }
        : null,
      bulk,
    });
  });
  // This task's own derived fields.
  const info = { eventId: event.id, taskId, before, after, ctx, project, ruleStamp, refused };
  await steps.run('own fields', async () => {
    const version = event.data?.after.updateTime;
    await fixTask(taskRef, after, parent, version, (t, p) => ownFields(info, t, p));
    await fixTask(taskRef, after, parent, version, (t) => badFieldValues(info, t));
  });
  // KD-86: a repeating task has no due date, and a finished one waits for the day of its next.
  const atMs = Date.parse(event.time);
  let atOnce = false;
  await steps.run('repeat day', async () => {
    const noDueDate =
      isSet(after.dueAt) && !!repeatOf(after) && (await repeatsHaveNoDueDate(firestore));
    atOnce = !noDueDate;
    await fixTask(taskRef, after, parent, event.data?.after.updateTime, (t) =>
      repeatFixes(event.id, before, t, { atMs, noDueDate, dated: isSet(after.dueAt) }),
    );
  });
  // KD-103: whoever is assigned is in the project from now on. Before the task-only access below, so
  // that the card never names someone with a task as not being in it.
  await steps.run('project people', async () => {
    const added = await addTaskPeople(firestore, {
      eventId: event.id,
      projectId,
      taskId,
      personIds: newlyAssigned(before, after),
      assignedAt: event.data?.after.updateTime,
      by: ruleStamp ? (ruleStamp.causeActorId ?? null) : actor.actorId,
      repeated: !before && after.serverOrigin === 'recurrence',
    });
    if (added.length) logger.debug('project people', { projectId, added });
  });
  // M2 derived state on other docs, once this task's own fields (responsibleIds) are written.
  await steps.run('collaboration', () => settleCollaboration(projectId, taskId, before, after));

  // Cascades from the root of a delete / restore (not from cascaded writes).
  await steps.run('subtasks', async () => {
    const actorId = actor.actorId ?? '';
    const deleted =
      before && !isSet(before.deletedAt) && isSet(after.deletedAt) && !isSet(after.deletedWith);
    const restored =
      before && isSet(before.deletedAt) && !isSet(after.deletedAt) && !isSet(before.deletedWith);
    if (deleted || restored) {
      // Restored or deleted again since: that change's own event does its subtasks.
      const now = await taskRef.get();
      if (now.exists && isSet(now.get('deletedAt')) === isSet(after.deletedAt)) {
        const cascade = deleted ? cascadeDelete : cascadeRestore;
        const n = await cascade(firestore, projectId, taskId, actorId);
        if (n) logger.debug('cascade', { projectId, taskId, deleted: !!deleted, n });
      }
    }
    // Children follow: once this task's own ancestorIds are settled, and whenever the people
    // assigned to it or above it change (KD-77).
    if (
      before &&
      ((!plan.update?.ancestorIds &&
        !valuesEqual(before.ancestorIds ?? [], after.ancestorIds ?? [])) ||
        !valuesEqual(inheritedIdsOf(before), inheritedIdsOf(after)))
    )
      await updateChildren(firestore, projectId, taskId);
  });

  await steps.run('number', async () => {
    if (!needsNumber(after)) return;
    const n = await assignTaskNumber(firestore, projectId, taskId);
    if (n !== null) logger.debug('task numbered', { projectId, taskId, number: n });
  });

  // M3 ------------------------------------------------------------------
  await steps.run('presence', async () => {
    if (accessChanged(before, after))
      await refreshTaskAccess(firestore, projectId, taskId, memberIds);
  });
  // Make a copy: the Clones pair and "created this as a copy" History (after the number).
  await steps.run('copy', async () => {
    if (!before && isSet(after.copyOf) && !isSet(after.movedFrom))
      await linkCopy(firestore, {
        eventId: event.id,
        copy: { projectId, taskId },
        copyData: after,
        actorId: actor.actorId,
      });
  });
  // A repeating task was completed: create the next one once.
  await steps.run('repeat', async () => {
    if (atOnce && shouldSpawnRepeat(before, after))
      await spawnNextRepeat(firestore, {
        projectId,
        taskId,
        eventId: event.id,
        after,
        project: projectData,
        actorId: actor.actorId,
      });
    else if (endsHere(after, atMs))
      await endRepeat(firestore, {
        eventId: event.id,
        projectId,
        taskId,
        recurrence: after.recurrence as Recurrence,
      });
  });
  // Its Linked tasks elsewhere: refresh, stop or resume.
  await steps.run('linked tasks', async () => {
    if (before && mirrorRelevantChange(before, after) && hasLinkedTasks(before, after))
      await refreshMirrorsOf(firestore, {
        source: { projectId, taskId },
        sourceData: (await taskRef.get()).data() ?? null,
        sourceProject: projectData,
        actorId: personActor.actorId,
        eventKey: event.id,
        retried: true,
      });
  });

  // M4: automation rules, last (a person's change to one task only; E73).
  await steps.run('rules', async () => {
    if (refused && before) return;
    await runRulesForWrite(firestore, {
      eventId: event.id,
      projectId,
      taskId,
      before,
      after: seen ?? after,
      project: projectData,
    });
  });
  steps.finish();
}

type TaskEvent = Parameters<
  Parameters<typeof onDocumentWritten<typeof TASK_WRITE_OPTIONS.document>>[1]
>[0];

/** gRPC statuses of an `update` whose precondition is not met, or on a missing document. */
const FAILED_PRECONDITION = 9;
const NOT_FOUND = 5;

function parentInfo(snap: DocumentSnapshot): ParentInfo {
  const ids = (field: string) =>
    Array.isArray(snap.get(field)) ? (snap.get(field) as string[]) : [];
  return {
    exists: snap.exists,
    ancestorIds: ids('ancestorIds'),
    assigneeIds: ids('assigneeIds'),
    inheritedIds: ids('inheritedIds'),
  };
}

type Doc = Record<string, unknown>;

/**
 * Write what `fixes` finds on a task. When the task changed since the event, or the event was
 * handled before, that is worked out again from the task as it is now.
 */
async function fixTask(
  taskRef: DocumentReference,
  after: Doc,
  parent: ParentInfo | null,
  version: Timestamp | undefined,
  fixes: (task: Doc, parent: ParentInfo | null) => Doc,
): Promise<void> {
  const update = fixes(after, parent);
  if (Object.keys(update).length === 0) return;
  if (version)
    try {
      await taskRef.update(update, { lastUpdateTime: version });
      return;
    } catch (err) {
      const code = (err as { code?: unknown }).code;
      if (code !== FAILED_PRECONDITION && code !== NOT_FOUND) throw err;
    }
  await taskRef.firestore.runTransaction(async (tx) => {
    const now = (await tx.get(taskRef)).data();
    if (!now || isSet(now.movedTo)) return;
    const parentId = typeof now.parentId === 'string' && now.parentId ? now.parentId : null;
    const nowParent =
      parentId && parentId !== taskRef.id ? await tx.get(taskRef.parent.doc(parentId)) : null;
    const again = fixes(now, nowParent && parentInfo(nowParent));
    if (Object.keys(again).length) tx.update(taskRef, again);
  });
}

interface FixInfo {
  eventId: string;
  taskId: string;
  before: Doc | null;
  after: Doc;
  ctx: DiffContext;
  project: ProjectInfo | null;
  ruleStamp: ServerWriteStamp | null;
  /** KD-94: where the task goes back to (`refusedFinish`). */
  refused: Doc | null;
}

/** The task's derived fields that are missing or wrong. */
function ownFields(info: FixInfo, task: Doc, parent: ParentInfo | null): Doc {
  const own = fixesOf(info, task, parent);
  // KD-91: whose approval it waits for. What is put right here first can change that, and that
  // write comes back as an event of its own.
  if (Object.keys(own).some((k) => k === 'statusCategory' || k.startsWith('completion.')))
    return own;
  const want = waitingForOf(task, info.ctx.approval ?? {});
  if (want === (task.waitingFor ?? null)) return own;
  return { ...own, waitingFor: want ?? FieldValue.delete() };
}

function fixesOf(info: FixInfo, task: Doc, parent: ParentInfo | null): Doc {
  const { taskId, before, after, project, refused } = info;
  const approval = info.ctx.approval ?? {};
  const now = FieldValue.serverTimestamp();
  const own = { ...planTaskFixes(taskId, before, task, project, parent, now).update };
  if (refused && valuesEqual(task.columnId, after.columnId))
    return {
      ...own,
      ...refused,
      serverNote: { code: 'approval_needed', at: now },
      serverWrite: {
        kind: 'system',
        id: `approval_needed_${info.eventId}`.slice(0, 300),
        reason: 'approval_needed',
      } satisfies ServerWriteStamp,
    };
  if (own.statusCategory === 'done' && leavesTypeAlone(before, after, task, approval))
    delete own.statusCategory;
  if (task.statusCategory === 'done' && isSet(task.sentBack)) own.sentBack = null;
  if (
    reopenedComplete(before, task, approval) &&
    valuesEqual(task.completion, after.completion) &&
    valuesEqual(task.columnId, after.columnId)
  )
    return {
      ...own,
      'completion.doneBy': {},
      ...(Object.keys(completionOf(task).photos).length ? { 'completion.photos': {} } : {}),
    };
  const photos = photoFixes(before, task);
  for (const id of photos.drop) own[`completion.photos.${id}`] = FieldValue.delete();
  for (const id of photos.finish) own[`completion.doneBy.${id}`] = now;
  // Completion resolution (E22), unless the column is being redirected anyway.
  const move =
    !own.columnId && project
      ? planCompletionResolution(before, task, project.columns, approval)
      : null;
  if (move) Object.assign(own, move, { serverNote: { code: 'completed_by_all', at: now } });
  // KD-56: what the server adds to a rule's write is not a person's change, so it starts no rules.
  if (Object.keys(own).length && info.ruleStamp)
    own.serverWrite = {
      kind: 'system',
      id: `rule_follow_up_${info.eventId}`.slice(0, 300),
      reason: 'rule_follow_up',
    } satisfies ServerWriteStamp;
  return own;
}

/** KD-86: see `planRepeatFixes`. Taking a due date off is not a person's change: it starts no rules. */
function repeatFixes(
  eventId: string,
  before: Doc | null,
  task: Doc,
  opts: { atMs: number; noDueDate: boolean; dated: boolean },
): Doc {
  const own = planRepeatFixes(before, task, opts);
  if (!('dueAt' in own)) return own;
  return {
    ...own,
    serverWrite: {
      kind: 'system',
      id: `repeat_no_due_${eventId}`.slice(0, 300),
      reason: 'repeat_no_due',
    } satisfies ServerWriteStamp,
  };
}

/** M4 backstop (E64): values of deleted fields, or of the wrong shape, are dropped. */
function badFieldValues(info: FixInfo, task: Doc): Doc {
  if (!task.fields || typeof task.fields !== 'object') return {};
  // Values of a just-deleted field or option are left to the clean-up in onProjectWrite,
  // which records History for each task (E66).
  const values = task.fields as Doc;
  const defs = info.ctx.fieldDefs;
  const bad = invalidFieldKeys(defs, values).filter((k) => {
    const d = defs?.[k];
    if (!d) return true;
    if (d.deletedAt != null) return false;
    return !(d.type === 'select' && typeof values[k] === 'string');
  });
  if (bad.length === 0) return {};
  const drop: Doc = {
    serverWrite: {
      kind: 'system',
      id: `field_backstop_${info.eventId}`.slice(0, 300),
      reason: 'field_backstop',
    } satisfies ServerWriteStamp,
  };
  for (const k of bad) drop[`fields.${k}`] = FieldValue.delete();
  return drop;
}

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
export function copiedByMove(task: DocumentSnapshot, createdAt: unknown): boolean {
  if (!(createdAt instanceof Timestamp)) return false;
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
  // KD-85: before the blockers, which leave out relations that are off. A move brings its own along.
  const flipped = before && after && isSet(before.deletedAt) !== isSet(after.deletedAt);
  if (flipped && !isSet(after.movedTo)) {
    const n = await settleRelationsOf(firestore, { projectId, taskId });
    if (n) logger.debug('relations follow', { projectId, taskId, n });
  }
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
  { document: 'projects/{projectId}/tasks/{taskId}/comments/{commentId}', retry: true },
  retried('onCommentWrite', async (event) => {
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
    // As they are now: a late event must not record or send what is gone.
    const [project, task, comment] = await firestore.getAll(
      firestore.collection(COL.projects).doc(projectId),
      taskRef,
      taskRef.collection(COL.comments).doc(commentId),
    );
    if (!task || projectGoing(project?.data())) return;
    if (!before && copiedByMove(task, after.createdAt)) return;
    const steps = new Steps({ projectId, taskId, commentId, eventId: event.id });
    let parentAuthorId: string | null = null;
    const parentCommentId = (!before ? after.parentCommentId : null) as unknown;
    if (typeof parentCommentId === 'string' && parentCommentId) {
      const parent = await taskRef.collection(COL.comments).doc(parentCommentId).get();
      const a = parent.get('authorId') as unknown;
      parentAuthorId = typeof a === 'string' ? a : null;
    }
    const drafts = diffComment(commentId, before, after, parentAuthorId);
    // A task that is gone or moved away has its History elsewhere, or none.
    await steps.run('history', async () => {
      if (task.exists && !isSet(task.get('movedTo')))
        await writeAuditEvents(
          firestore,
          projectId,
          taskId,
          event.id,
          resolveActor(before, after, 'authorId'),
          drafts,
        );
    });
    await steps.run('deleted text', async () => {
      const deletedNow = before && before.deletedAt == null && after.deletedAt != null;
      if (deletedNow && typeof before.authorId === 'string' && typeof before.body === 'string')
        await saveDeletedCommentText(
          firestore,
          before.authorId,
          { projectId, taskId, commentId },
          before.body,
        );
    });
    await steps.run('notifications', async () => {
      const now = comment?.data();
      if (!now || isSet(now.deletedAt)) return;
      const mentioned = (ids: unknown) =>
        ((ids ?? []) as string[]).filter((id) => ((now.mentionIds ?? []) as string[]).includes(id));
      const info = { eventId: event.id, projectId, taskId, commentId };
      if (!before && typeof after.authorId === 'string')
        await notifyNewComment(firestore, {
          ...info,
          // People mentioned by an edit since are told by the event of that edit.
          comment: { ...after, body: now.body, mentionIds: mentioned(after.mentionIds) },
          parentAuthorId,
        });
      const edited = drafts.find((d) => d.type === 'comment_edited');
      await notifyAddedMentions(firestore, {
        ...info,
        comment: { ...after, body: now.body, mentionIds: now.mentionIds },
        addedMentionIds: mentioned(edited?.meta?.addedMentionIds),
      });
    });
    steps.finish();
  }),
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
