/**
 * Move to project (M3: C11; ux-spec 12A.7, E50, A54, A55). See
 * packages/shared/src/move.ts for the contract.
 *
 * Order (each step is safe to repeat if a call fails half way):
 * 1. checks; short numbers taken from the target counter in one transaction
 *    (a retry reuses the numbers of tasks already created there);
 * 2. the task and its subtree are created under the target with the same ids
 *    and `movedFrom` (onTaskWrite records nothing for them and notifies no one);
 * 3. subcollections are copied (comments, attachments with their files, time
 *    entries, History; relations with their other sides re-pointed in the
 *    same batch, so onRelationWrite sees both sides matching), and a
 *    `moved_project` History entry is added;
 * 4. Linked tasks are re-pointed and refreshed; pins move;
 * 5. the old docs become tombstones `{movedTo, movedAt, deletedAt}` and the
 *    old subcollections are deleted (old files go with the attachment docs);
 * 6. assignees and the creator (not the mover) get an Inbox row.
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
  pinId,
  relationDocId,
  shortTaskId,
  type Column,
  type FieldDef,
  type MoveErrorCode,
  type MoveTaskResult,
  type Tag,
} from '@karyavali/shared';
import { storage } from '../lib/admin';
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

export async function moveTaskToProject(
  db: Firestore,
  input: { callerId: string; projectId: string; taskId: string; toProjectId: string },
): Promise<MoveTaskResult> {
  const { callerId, projectId, taskId, toProjectId } = input;
  if (projectId === toProjectId) throw new MoveError('same_project', 'Already in this project');
  const projects = db.collection(COL.projects);
  const fromTasks = projects.doc(projectId).collection(COL.tasks);
  const toTasks = projects.doc(toProjectId).collection(COL.tasks);
  const [fromProject, toProject, rootSnap, fromRole, toRole] = await Promise.all([
    projects.doc(projectId).get(),
    projects.doc(toProjectId).get(),
    fromTasks.doc(taskId).get(),
    roleOf(db, projectId, callerId),
    roleOf(db, toProjectId, callerId),
  ]);
  if (!fromProject.exists || !toProject.exists || !rootSnap.exists)
    throw new MoveError('not_found', 'Task or project not found');
  const root = rootSnap.data() as DocumentData;
  if (isSet(root.movedTo)) throw new MoveError('moved', 'This task was already moved');
  if (root.kind === 'mirror') throw new MoveError('linked_task', 'Linked tasks cannot be moved');
  if (fromRole !== 'owner' && fromRole !== 'member')
    throw new MoveError('not_editor', 'Only Owners and Members can move tasks');
  if (toRole !== 'owner' && toRole !== 'member')
    throw new MoveError('target_not_editor', 'You can only move into your projects');
  if (isSet(root.deletedAt)) throw new MoveError('deleted', 'This task is deleted');
  if (root.archived === true) throw new MoveError('archived', 'This task is archived');
  if (fromProject.get('archived') === true)
    throw new MoveError('project_archived', 'This project is archived');
  if (toProject.get('archived') === true)
    throw new MoveError('target_archived', 'That project is archived');

  const fromData = fromProject.data() as DocumentData;
  const toData = toProject.data() as DocumentData;
  const subs = await fromTasks.where('ancestorIds', 'array-contains', taskId).get();
  const docs: DocumentSnapshot[] = [rootSnap, ...subs.docs].filter((d) => !isSet(d.get('movedTo')));
  const movedIds = new Set(docs.map((d) => d.id));
  const fromKey = typeof fromData.key === 'string' ? fromData.key : '';
  const toKey = typeof toData.key === 'string' ? toData.key : '';
  const toColumns: Column[] = projectInfo(toData).columns;
  const fromTags = (fromData.tags ?? {}) as Record<string, Tag>;
  const toTags = (toData.tags ?? {}) as Record<string, Tag>;
  const fromFields = (fromData.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const toFields = (toData.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const droppedFields = new Set<string>();

  // 1. Numbers (reuse those of tasks already created by an earlier, failed call).
  const existing = await db.getAll(...docs.map((d) => toTasks.doc(d.id)));
  const numbers = new Map<string, number>();
  for (const e of existing)
    if (
      e.exists &&
      e.get('movedFrom.projectId') === projectId &&
      typeof e.get('number') === 'number'
    )
      numbers.set(e.id, e.get('number') as number);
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
  const movedAt = Timestamp.now();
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
    delete rest.inheritedIds;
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

  // 4. Linked tasks follow; pins move.
  for (const d of docs) {
    const from = { projectId, taskId: d.id };
    const to = { projectId: toProjectId, taskId: d.id };
    const n = await repointMirrorsForMove(db, from, to);
    if (n) {
      const moved = await toTasks.doc(d.id).get();
      await refreshMirrorsOf(db, {
        source: to,
        sourceData: moved.data() ?? null,
        sourceProject: toData,
        actorId: callerId,
        eventKey: `move_${movedAt.toMillis()}`,
      });
    }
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

  // 5. Tombstones, then the old subcollections.
  for (const d of docs) {
    const data = (d.data() ?? {}) as Record<string, unknown>;
    await b.room(1);
    b.set(fromTasks.doc(d.id), {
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
      deletedAt: movedAt,
      deletedWith: null,
      movedTo: { projectId: toProjectId, taskId: d.id },
      movedAt,
      createdAt: data.createdAt ?? movedAt,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: callerId,
    });
  }
  await b.flush();
  for (const d of docs) {
    for (const c of [COL.comments, COL.attachments, COL.timeLogs, COL.links, COL.audit]) {
      const snap = await fromTasks.doc(d.id).collection(c).get();
      for (const x of snap.docs) {
        await b.room(1);
        b.delete(x.ref);
      }
    }
  }
  await b.flush();

  // 6. Inbox: assignees and creator, never the mover (Inbox only).
  const toNumber = numbers.get(taskId) ?? 0;
  const shortId = shortTaskId(toKey, toNumber) ?? '';
  const recipients = [
    ...new Set([
      ...strings(root.assigneeIds),
      ...(typeof root.creatorId === 'string' ? [root.creatorId] : []),
    ]),
  ].filter((id) => id !== callerId);
  if (recipients.length)
    await deliver(
      db,
      recipients.map((id) => ({
        type: 'moved_project' as const,
        recipientId: id,
        actorId: callerId,
        projectId: toProjectId,
        taskId,
        meta: {
          taskTitle: typeof root.title === 'string' ? root.title : null,
          shortId,
          projectName: typeof fromData.name === 'string' ? fromData.name : null,
          toProjectName: typeof toData.name === 'string' ? toData.name : null,
        },
      })),
      { eventKey: `move_${projectId}_${taskId}_${movedAt.toMillis()}` },
    ).catch((err: unknown) => {
      logger.error('move notifications failed', { taskId, error: String(err) });
    });

  logger.info('task moved', { projectId, taskId, toProjectId, moved: docs.length });
  return {
    projectId: toProjectId,
    taskId,
    number: toNumber,
    shortId,
    movedCount: docs.length,
    droppedTagNames,
    droppedFieldNames,
  };
}
