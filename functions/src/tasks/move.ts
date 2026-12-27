/**
 * Move to project (M3: C11; ux-spec 12A.7, E50, A54, A55). See
 * packages/shared/src/move.ts for the contract.
 *
 * Order (each step is safe to repeat if a call fails half way):
 * 1. checks; short numbers taken from the target counter in one transaction
 *    (a retry reuses the numbers and the time of tasks already created there);
 * 2. the task and its subtree are created under the target with the same ids
 *    and `movedFrom` (onTaskWrite records nothing for them and notifies no one);
 * 3. subcollections are copied (comments, attachments with their files, time
 *    entries, History; relations with their other sides re-pointed in the
 *    same batch, so onRelationWrite sees both sides matching), and a
 *    `moved_project` History entry is added;
 * 4. the old docs become tombstones `{movedTo, movedAt, deletedAt}`, in a
 *    transaction: from here the task is in its new project, and only there.
 *    Of two moves of one task to different projects, the second finds it moved;
 * 5. Linked tasks are re-pointed and refreshed; pins move; the old
 *    subcollections are deleted (old files go with the attachment docs);
 * 6. assignees and the creator (not the mover) get an Inbox row.
 *
 * A server job (KD-62, ../jobs) runs the same steps with `resume`: a task whose move stopped after
 * step 4 is finished, not refused as moved. `undoMove` takes back steps 1 to 3 when it gives up.
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type DocumentSnapshot,
  type WriteBatch,
} from 'firebase-admin/firestore';
import {
  COL,
  inheritedIdsOf,
  mapColumnByCategory,
  mapFieldsByName,
  mapTagsByName,
  mayMoveOut,
  paths,
  pinId,
  relationDocId,
  shortTaskId,
  type Column,
  type FieldDef,
  type MoveErrorCode,
  type MoveTaskResult,
  type Tag,
  decidingApprover,
} from '@karyavali/shared';
import { storage } from '../lib/admin';
import { approvalOf, completionOf, taskForApprover } from '../approval/plan';
import { recomputeBlockers } from '../collab/service';
import type { NotifyEvent } from '../notify/plan';
import { deliver } from '../notify/service';
import { refreshMirrorsOf, repointMirrorsForMove } from '../mirrors/service';
import { projectInfo } from './integrity';

export class MoveError extends Error {
  constructor(
    readonly code: MoveErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const isSet = (v: unknown): boolean => v !== undefined && v !== null;
const BATCH = 400;

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

class Batcher {
  private batch: WriteBatch;
  private n = 0;
  constructor(private readonly db: Firestore) {
    this.batch = db.batch();
  }
  async room(k: number): Promise<void> {
    if (this.n + k > BATCH) await this.flush();
  }
  set(ref: DocumentReference, data: DocumentData): void {
    this.batch.set(ref, data);
    this.n++;
  }
  delete(ref: DocumentReference): void {
    this.batch.delete(ref);
    this.n++;
  }
  async flush(): Promise<void> {
    if (this.n === 0) return;
    await this.batch.commit();
    this.batch = this.db.batch();
    this.n = 0;
  }
}

const roleOf = async (db: Firestore, projectId: string, pid: string) =>
  (await db.doc(`${COL.projects}/${projectId}/${COL.members}/${pid}`).get()).get('role') as unknown;

function attachmentPath(projectId: string, taskId: string, id: string, kind: string): string {
  return `attachments/${projectId}/${taskId}/${id}/${kind}`;
}

export interface MoveInput {
  callerId: string;
  projectId: string;
  taskId: string;
  toProjectId: string;
}

/** What a move did, and the Inbox rows it owes (`eventKey` makes them once). */
export interface Moved {
  result: MoveTaskResult;
  events: NotifyEvent[];
  eventKey: string;
}

/** Can this person move tasks from one project to the other at all? Throws MoveError. */
export async function checkMoveProjects(
  db: Firestore,
  { callerId, projectId, toProjectId }: Omit<MoveInput, 'taskId'>,
): Promise<{ from: DocumentData; to: DocumentData }> {
  if (projectId === toProjectId) throw new MoveError('same_project', 'Already in this project');
  const projects = db.collection(COL.projects);
  const [fromProject, toProject, fromRole, toRole] = await Promise.all([
    projects.doc(projectId).get(),
    projects.doc(toProjectId).get(),
    roleOf(db, projectId, callerId),
    roleOf(db, toProjectId, callerId),
  ]);
  const from = fromProject.data();
  const to = toProject.data();
  if (!from || !to) throw new MoveError('not_found', 'Project not found');
  if (fromRole !== 'owner' && fromRole !== 'member')
    throw new MoveError('not_editor', 'Only Owners and Members can move tasks');
  if (toRole !== 'owner' && toRole !== 'member')
    throw new MoveError('target_not_editor', 'You can only move into your projects');
  if (from.archived === true) throw new MoveError('project_archived', 'This project is archived');
  if (to.archived === true) throw new MoveError('target_archived', 'That project is archived');
  return { from, to };
}

export async function moveTaskToProject(db: Firestore, input: MoveInput): Promise<MoveTaskResult> {
  const { result, events, eventKey } = await moveTaskSteps(db, input);
  if (events.length)
    await deliver(db, events, { eventKey }).catch((err: unknown) => {
      logger.error('move notifications failed', { taskId: input.taskId, error: String(err) });
    });
  return result;
}

/** The move without its notifications. */
export async function moveTaskSteps(
  db: Firestore,
  input: MoveInput & { resume?: boolean },
): Promise<Moved> {
  const { callerId, projectId, taskId, toProjectId } = input;
  const projects = db.collection(COL.projects);
  const fromTasks = projects.doc(projectId).collection(COL.tasks);
  const toTasks = projects.doc(toProjectId).collection(COL.tasks);
  const rootSnap = await fromTasks.doc(taskId).get();
  const movedTo = rootSnap.get('movedTo.projectId') as unknown;
  // It is there already, so rights no longer matter: only the rest of the move is left to do.
  if (input.resume && movedTo === toProjectId) return finishMove(db, input);
  // A task whose project is gone or closed to this person says so before anything about the task.
  const { from: fromData, to: toData } = await checkMoveProjects(db, input);
  const root = rootSnap.data();
  if (!root) throw new MoveError('not_found', 'Task not found');
  if (isSet(root.movedTo)) throw new MoveError('moved', 'This task was already moved');
  if (root.kind === 'mirror') throw new MoveError('linked_task', 'Linked tasks cannot be moved');
  if (isSet(root.deletedAt)) throw new MoveError('deleted', 'This task is deleted');
  if (root.archived === true) throw new MoveError('archived', 'This task is archived');

  const subs = await fromTasks.where('ancestorIds', 'array-contains', taskId).get();
  const docs: DocumentSnapshot[] = [rootSnap, ...subs.docs].filter((d) => !isSet(d.get('movedTo')));
  const approval = approvalOf(fromData);
  const kept = docs
    .filter((d) => d.get('statusCategory') !== 'done' && d.get('kind') !== 'mirror')
    .map((d) => taskForApprover(d.data() ?? {}))
    .filter((t) => !mayMoveOut(t, approval, callerId));
  if (kept.some((t) => decidingApprover(t, approval)))
    throw new MoveError('needs_approver', 'Only its approver or the project Owner can move this');
  if (kept.length)
    throw new MoveError('needs_photo', 'Only its creator or the project Owner can move this');
  const movedIds = new Set(docs.map((d) => d.id));
  const fromKey = typeof fromData.key === 'string' ? fromData.key : '';
  const toKey = typeof toData.key === 'string' ? toData.key : '';
  const toColumns: Column[] = projectInfo(toData).columns;
  const fromTags = (fromData.tags ?? {}) as Record<string, Tag>;
  const toTags = (toData.tags ?? {}) as Record<string, Tag>;
  const fromFields = (fromData.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const toFields = (toData.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const droppedFields = new Set<string>();

  // 1. Numbers (reuse those of tasks already created by an earlier, failed call, and its time, so
  // History gets one entry).
  const existing = await db.getAll(...docs.map((d) => toTasks.doc(d.id)));
  const numbers = new Map<string, number>();
  let startedAt: Timestamp | null = null;
  for (const e of existing) {
    if (!isCopyFrom(e, projectId)) continue;
    if (typeof e.get('number') === 'number') numbers.set(e.id, e.get('number') as number);
    const at = e.get('movedFrom.at') as unknown;
    if (e.id === taskId && at instanceof Timestamp) startedAt = at;
  }
  const need = docs.filter((d) => !numbers.has(d.id));
  if (need.length) {
    const first = await db.runTransaction(async (tx) => {
      const p = await tx.get(projects.doc(toProjectId));
      const next = p.get('nextNumber') as unknown;
      const n = typeof next === 'number' && Number.isInteger(next) && next >= 1 ? next : 1;
      tx.update(p.ref, { nextNumber: n + need.length });
      return n;
    });
    need.forEach((d, i) => numbers.set(d.id, first + i));
  }

  // 2. The tasks in their new home.
  const movedAt = startedAt ?? Timestamp.now();
  const dropped = new Set<string>();
  const b = new Batcher(db);
  // KD-77: people assigned above the moved task stay behind; inside it they come along. Parents
  // first, so each subtask adds to what its parent has.
  docs.sort((x, y) => strings(x.get('ancestorIds')).length - strings(y.get('ancestorIds')).length);
  const peopleBelow = new Map<string, string[]>();
  const inheritedIn = (d: DocumentSnapshot): string[] =>
    d.id === taskId ? [] : (peopleBelow.get(String(d.get('parentId'))) ?? []);
  for (const d of docs)
    peopleBelow.set(
      d.id,
      inheritedIdsOf({ assigneeIds: strings(d.get('assigneeIds')), inheritedIds: inheritedIn(d) }),
    );
  for (const d of docs) {
    const data = (d.data() ?? {}) as Record<string, unknown>;
    const isRoot = d.id === taskId;
    const col = mapColumnByCategory(toColumns, data.statusCategory as string);
    const tags = mapTagsByName(strings(data.tagIds), fromTags, toTags);
    for (const n of tags.droppedTagNames) dropped.add(n);
    // M4 (E68): field values map by name and type; the rest are dropped and named.
    const mappedFields = mapFieldsByName(
      (data.fields ?? null) as Record<string, unknown> | null,
      fromFields,
      toFields,
    );
    for (const n of mappedFields.droppedFieldNames) droppedFields.add(n);
    const anc = strings(data.ancestorIds);
    const oldShort = fromKey
      ? shortTaskId(fromKey, typeof data.number === 'number' ? data.number : null)
      : null;
    const rest: Record<string, unknown> = { ...data };
    delete rest.mirrorCount;
    delete rest.mirrorTotal;
    delete rest.serverNote;
    delete rest.serverWrite;
    delete rest.fields;
    delete rest.bulkId;
    // KD-94: the other project's approver counts there.
    delete rest.approver;
    delete rest.approverBy;
    delete rest.sentBack;
    delete rest.waitingFor;
    delete rest.inheritedIds;
    // KD-91: a photo still on its way is not coming to the new project.
    const { doneBy, photos } = completionOf(data);
    const arrived = Object.entries(photos).filter(([id]) => id in doneBy);
    if (arrived.length < Object.keys(photos).length)
      rest.completion = { ...(data.completion as object), photos: Object.fromEntries(arrived) };
    const inheritedIds = inheritedIn(d);
    await b.room(1);
    b.set(toTasks.doc(d.id), {
      ...rest,
      columnId: col?.id ?? data.columnId,
      statusCategory: col?.category ?? data.statusCategory,
      tagIds: tags.tagIds,
      ...(Object.keys(mappedFields.fields).length ? { fields: mappedFields.fields } : {}),
      number: numbers.get(d.id),
      previousShortIds: [...strings(data.previousShortIds), ...(oldShort ? [oldShort] : [])],
      parentId: isRoot ? null : (data.parentId ?? null),
      ancestorIds: isRoot ? [] : anc.slice(Math.max(0, anc.indexOf(taskId))),
      ...(inheritedIds.length ? { inheritedIds } : {}),
      movedFrom: { projectId, taskId: d.id, at: movedAt },
      movedTo: null,
      lastModifiedBy: callerId,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await b.flush();

  // 3. Subcollections.
  const droppedTagNames = [...dropped];
  const droppedFieldNames = [...droppedFields];
  for (const d of docs) {
    const src = fromTasks.doc(d.id);
    const dst = toTasks.doc(d.id);
    const [comments, attachments, timeLogs, links, audit] = await Promise.all(
      [COL.comments, COL.attachments, COL.timeLogs, COL.links, COL.audit].map((c) =>
        src.collection(c).get(),
      ),
    );
    for (const c of comments?.docs ?? []) {
      await b.room(1);
      b.set(dst.collection(COL.comments).doc(c.id), c.data());
    }
    for (const t of timeLogs?.docs ?? []) {
      await b.room(1);
      b.set(dst.collection(COL.timeLogs).doc(t.id), t.data());
    }
    for (const a of audit?.docs ?? []) {
      await b.room(1);
      b.set(dst.collection(COL.audit).doc(a.id), a.data());
    }
    for (const a of attachments?.docs ?? []) {
      const data = a.data();
      const next: DocumentData = {
        ...data,
        storagePath: attachmentPath(toProjectId, d.id, a.id, 'file'),
        ...(data.thumbPath ? { thumbPath: attachmentPath(toProjectId, d.id, a.id, 'thumb') } : {}),
      };
      if (!isSet(data.deletedAt))
        for (const kind of ['file', ...(data.thumbPath ? ['thumb'] : [])]) {
          try {
            await storage()
              .bucket()
              .file(attachmentPath(projectId, d.id, a.id, kind))
              .copy(attachmentPath(toProjectId, d.id, a.id, kind));
          } catch (err) {
            logger.warn('attachment file copy failed', {
              taskId: d.id,
              id: a.id,
              kind,
              error: String(err),
            });
          }
        }
      await b.room(1);
      b.set(dst.collection(COL.attachments).doc(a.id), next);
    }
    for (const l of links?.docs ?? []) {
      const data = l.data();
      const op = String(data.otherProjectId);
      const ot = String(data.otherTaskId);
      const inside = op === projectId && movedIds.has(ot);
      const otherProject = inside ? toProjectId : op;
      await b.room(3);
      b.set(dst.collection(COL.links).doc(relationDocId(otherProject, ot)), {
        ...data,
        otherProjectId: otherProject,
      });
      if (!inside) {
        const otherTask = projects.doc(op).collection(COL.tasks).doc(ot);
        const inv = await otherTask.collection(COL.links).doc(relationDocId(projectId, d.id)).get();
        if (inv.exists) {
          b.set(otherTask.collection(COL.links).doc(relationDocId(toProjectId, d.id)), {
            ...inv.data(),
            otherProjectId: toProjectId,
          });
          b.delete(inv.ref);
        }
      }
    }
    await b.room(1);
    b.set(dst.collection(COL.audit).doc(`move_${movedAt.toMillis()}_${d.id}`), {
      type: 'moved_project',
      field: null,
      old: projectId,
      new: toProjectId,
      meta: {
        fromProjectId: projectId,
        toProjectId,
        fromProjectName: typeof fromData.name === 'string' ? fromData.name : null,
        toProjectName: typeof toData.name === 'string' ? toData.name : null,
        fromShortId: fromKey
          ? shortTaskId(
              fromKey,
              typeof d.get('number') === 'number' ? (d.get('number') as number) : null,
            )
          : null,
        toShortId: toKey ? shortTaskId(toKey, numbers.get(d.id) ?? null) : null,
        droppedTagNames: d.id === taskId ? droppedTagNames : [],
        droppedFieldNames: d.id === taskId ? droppedFieldNames : [],
      },
      actorId: callerId,
      actorKind: 'user',
      at: FieldValue.serverTimestamp(),
    });
  }
  await b.flush();

  // 4. Tombstones: the root and as many subtasks as fit in one transaction; finishMove does the rest.
  await db.runTransaction(async (tx) => {
    const [now, copy] = await tx.getAll(fromTasks.doc(taskId), toTasks.doc(taskId));
    if (!now?.exists || isSet(now.get('movedTo')))
      throw new MoveError('moved', 'This task was moved meanwhile');
    if (!copy || !isCopyFrom(copy, projectId)) throw new Error('the copy in the target is gone');
    for (const d of docs.slice(0, BATCH))
      tx.set(d.ref, tombstone(d, { toProjectId, movedAt, callerId }));
  });

  const moved = await finishMove(db, input);
  return { ...moved, result: { ...moved.result, droppedTagNames, droppedFieldNames } };
}

/** A task made here by a move out of `fromProjectId` (a tombstone here is an older, finished move). */
const isCopyFrom = (d: DocumentSnapshot, fromProjectId: string): boolean =>
  d.exists && d.get('movedFrom.projectId') === fromProjectId && !isSet(d.get('movedTo'));

function tombstone(
  d: DocumentSnapshot,
  move: { toProjectId: string; movedAt: Timestamp; callerId: string },
): DocumentData {
  const data = (d.data() ?? {}) as Record<string, unknown>;
  return {
    kind: 'task',
    title: data.title ?? '',
    columnId: data.columnId ?? '',
    statusCategory: data.statusCategory ?? 'open',
    order: data.order ?? 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: strings(data.assigneeIds),
    responsibleIds: strings(data.responsibleIds),
    // Someone who has the subtask open follows it (KD-77).
    ...(strings(data.inheritedIds).length ? { inheritedIds: strings(data.inheritedIds) } : {}),
    completion: data.completion ?? { mode: 'any', doneBy: {} },
    creatorId: data.creatorId ?? null,
    number: data.number ?? null,
    archived: false,
    parentId: null,
    ancestorIds: [],
    deletedAt: move.movedAt,
    deletedWith: null,
    movedTo: { projectId: move.toProjectId, taskId: d.id },
    movedAt: move.movedAt,
    createdAt: data.createdAt ?? move.movedAt,
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: move.callerId,
  };
}

/** Steps 5 and 6, for a task that is a tombstone already. Safe to run again at any point. */
async function finishMove(db: Firestore, input: MoveInput): Promise<Moved> {
  const { projectId, taskId, toProjectId } = input;
  const projects = db.collection(COL.projects);
  const fromTasks = projects.doc(projectId).collection(COL.tasks);
  const toTasks = projects.doc(toProjectId).collection(COL.tasks);
  const [fromProject, toProject, root, target] = await Promise.all([
    projects.doc(projectId).get(),
    projects.doc(toProjectId).get(),
    fromTasks.doc(taskId).get(),
    toTasks.doc(taskId).get(),
  ]);
  const movedAt = root.get('movedAt') as Timestamp;
  const callerId = String(root.get('lastModifiedBy') ?? input.callerId);
  const b = new Batcher(db);

  // Subtasks that did not fit in the transaction of step 4: copied, but no tombstone yet.
  const left = (await fromTasks.where('ancestorIds', 'array-contains', taskId).get()).docs;
  if (left.length) {
    const copies = await db.getAll(...left.map((d) => toTasks.doc(d.id)));
    for (const [i, d] of left.entries()) {
      if (!copies[i] || !isCopyFrom(copies[i], projectId)) continue;
      await b.room(1);
      b.set(d.ref, tombstone(d, { toProjectId, movedAt, callerId }));
    }
    await b.flush();
  }
  const docs = (await fromTasks.where('movedAt', '==', movedAt).get()).docs.filter(
    (d) => d.get('movedTo.projectId') === toProjectId,
  );

  // 5. Linked tasks follow; pins move; the old subcollections go.
  for (const d of docs) {
    const from = { projectId, taskId: d.id };
    const to = { projectId: toProjectId, taskId: d.id };
    const repointed = await repointMirrorsForMove(db, from, to);
    const moved = d.id === taskId ? target : await toTasks.doc(d.id).get();
    // Or they were re-pointed by a call that stopped before refreshing them.
    if (repointed || Number(moved.get('mirrorTotal') ?? 0) > 0)
      await refreshMirrorsOf(db, {
        source: to,
        sourceData: (await toTasks.doc(d.id).get()).data() ?? null,
        sourceProject: toProject.data() ?? null,
        actorId: callerId,
        eventKey: `move_${movedAt.toMillis()}`,
      });
    const pins = await db.collectionGroup(COL.pins).where('taskId', '==', d.id).get();
    for (const p of pins.docs) {
      if (p.get('projectId') !== projectId) continue;
      const owner = p.ref.parent.parent;
      if (!owner) continue;
      await b.room(2);
      b.set(owner.collection(COL.pins).doc(pinId('task', toProjectId, d.id)), {
        ...p.data(),
        projectId: toProjectId,
      });
      b.delete(p.ref);
    }
  }
  await b.flush();
  for (const d of docs) await deleteSubcollections(b, d.ref);
  await b.flush();

  // 6. Inbox: assignees and creator, never the mover (Inbox only).
  const toKey = String(toProject.get('key') ?? '');
  const number = Number(target.get('number') ?? 0);
  const shortId = shortTaskId(toKey, number) ?? '';
  const nameOf = (v: unknown) => (typeof v === 'string' ? v : null);
  const creatorId = nameOf(root.get('creatorId'));
  const recipients = [
    ...new Set([...strings(root.get('assigneeIds')), ...(creatorId ? [creatorId] : [])]),
  ].filter((id) => id !== callerId);
  // Someone else moved it there before a job came to it: they were told then.
  const mine = callerId === input.callerId;
  logger.info('task moved', { projectId, taskId, toProjectId, moved: docs.length });
  return {
    result: {
      projectId: toProjectId,
      taskId,
      number,
      shortId,
      movedCount: docs.length,
      droppedTagNames: [],
      droppedFieldNames: [],
    },
    events: (mine ? recipients : []).map((id) => ({
      type: 'moved_project' as const,
      recipientId: id,
      actorId: callerId,
      projectId: toProjectId,
      taskId,
      meta: {
        taskTitle: nameOf(root.get('title')),
        shortId,
        projectName: nameOf(fromProject.get('name')),
        toProjectName: nameOf(toProject.get('name')),
      },
    })),
    eventKey: `move_${projectId}_${taskId}_${movedAt.toMillis()}`,
  };
}

const SUBCOLLECTIONS = [COL.comments, COL.attachments, COL.timeLogs, COL.links, COL.audit];

async function deleteSubcollections(b: Batcher, task: DocumentReference): Promise<void> {
  for (const c of SUBCOLLECTIONS)
    for (const x of (await task.collection(c).get()).docs) {
      await b.room(1);
      b.delete(x.ref);
    }
}

/**
 * Takes back a move that stopped before step 4, so the task is only where it was. Does nothing when
 * nothing was made in the target, or when the task did move (then the answer is true).
 */
export async function undoMove(db: Firestore, input: MoveInput): Promise<boolean> {
  const { projectId, taskId, toProjectId } = input;
  const projects = db.collection(COL.projects);
  const source = projects.doc(projectId).collection(COL.tasks).doc(taskId);
  const toTasks = projects.doc(toProjectId).collection(COL.tasks);
  const below = await toTasks.where('ancestorIds', 'array-contains', taskId).get();
  // The root goes in a transaction: step 4 of a move that is still running then fails.
  const home = await db.runTransaction(async (tx) => {
    const [now, copy] = await tx.getAll(source, toTasks.doc(taskId));
    const at = (now?.get('movedTo.projectId') as string | undefined) ?? projectId;
    if (at === toProjectId) return at;
    if (!now?.exists || !copy || !isCopyFrom(copy, projectId)) return null;
    tx.delete(copy.ref);
    return at;
  });
  if (!home || home === toProjectId) return home !== null;
  const ids = [taskId, ...below.docs.filter((d) => isCopyFrom(d, projectId)).map((d) => d.id)];
  const b = new Batcher(db);
  const related: { projectId: string; taskId: string }[] = [];
  for (const id of ids) {
    const copy = toTasks.doc(id);
    const [links, files] = await Promise.all([
      copy.collection(COL.links).get(),
      copy.collection(COL.attachments).get(),
    ]);
    for (const l of links.docs) {
      const other = {
        projectId: String(l.get('otherProjectId')),
        taskId: String(l.get('otherTaskId')),
      };
      if (other.projectId === toProjectId && ids.includes(other.taskId)) continue;
      const otherLinks = db.doc(paths.task(other.projectId, other.taskId)).collection(COL.links);
      const inv = await otherLinks.doc(relationDocId(toProjectId, id)).get();
      // Both sides in one write: onRelationWrite, coming late, then has nothing to mirror.
      await b.room(3);
      b.delete(l.ref);
      b.delete(inv.ref);
      if (!inv.exists) continue;
      b.set(otherLinks.doc(relationDocId(home, id)), { ...inv.data(), otherProjectId: home });
      related.push(other);
    }
    // onAttachmentWrite would delete the files later, when a new try may have copied them again.
    for (const f of files.docs) {
      await b.room(1);
      b.set(f.ref, { ...f.data(), moveUndone: true });
    }
    await b.flush();
    if (files.size)
      try {
        const prefix = `attachments/${toProjectId}/${id}/`;
        await storage().bucket().deleteFiles({ prefix, force: true });
      } catch (err) {
        logger.warn('files of an undone move not deleted', { taskId: id, error: String(err) });
      }
    await deleteSubcollections(b, copy);
    if (id !== taskId) {
      await b.room(1);
      b.delete(copy);
    }
  }
  await b.flush();
  for (const other of related) await recomputeBlockers(db, other);
  logger.warn('move undone', { projectId, taskId, toProjectId, tasks: ids.length });
  return false;
}
