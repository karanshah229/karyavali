/**
 * Firestore I/O for M2a collaboration: project cards and task-only access,
 * blockers, subtask counts, relation mirroring, pending memberships and the
 * deleted-comment store. Pure decisions live in ./plan.ts.
 */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  deletedCommentDocId,
  inverseRelation,
  isOpenBlocker,
  relationDocId,
  shortTaskId,
  type RelationType,
} from '@karyavali/shared';
import type { AuditEntry } from '../audit/service';
import { valuesEqual } from '../lib/equality';
import { untilSettled } from '../lib/events';
import { cardFields, sameCard } from './plan';
import { readTaskPeople } from './task-people';

const BATCH = 400;

const tasksCol = (db: Firestore, projectId: string) =>
  db.collection(COL.projects).doc(projectId).collection(COL.tasks);

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

// ---------------------------------------------------------------- project cards

/**
 * Rewrite projectCards/{projectId} from the project and its `taskPeople` (keeping taskAccessIds),
 * or delete it when the project is gone. Returns true if it changed.
 */
export async function refreshProjectCard(db: Firestore, projectId: string): Promise<boolean> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  const cardRef = db.collection(COL.projectCards).doc(projectId);
  return db.runTransaction(async (tx) => {
    const [project, card, people] = await Promise.all([
      tx.get(projectRef),
      tx.get(cardRef),
      readTaskPeople(tx, projectRef),
    ]);
    if (!project.exists) {
      if (card.exists) tx.delete(cardRef);
      return card.exists;
    }
    const memberIds = strings(project.get('memberIds'));
    const taskAccess = strings(card.get('taskAccessIds')).filter((id) => !memberIds.includes(id));
    const next = cardFields(project.data() as DocumentData, taskAccess, people);
    if (card.exists && sameCard(card.data() as DocumentData, next)) return false;
    tx.set(cardRef, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return true;
  });
}

/** Is this person an assignee or responsible on any live task of the project? */
async function onAnyLiveTask(db: Firestore, projectId: string, personId: string): Promise<boolean> {
  const snap = await tasksCol(db, projectId)
    .where('responsibleIds', 'array-contains', personId)
    .where('deletedAt', '==', null)
    .limit(1)
    .get();
  return !snap.empty;
}

/**
 * Recompute task-only access for these people in a project: a non-member who
 * is responsible on a live task is in the card's taskAccessIds (and so may
 * read the card). Returns the ids added and removed.
 */
export async function syncTaskAccess(
  db: Firestore,
  projectId: string,
  personIds: readonly string[],
): Promise<{ added: string[]; removed: string[] }> {
  const unique = [...new Set(personIds.filter(Boolean))];
  const all = { added: [] as string[], removed: [] as string[] };
  if (unique.length === 0) return all;
  await untilSettled(async () => {
    const r = await syncTaskAccessOnce(db, projectId, unique);
    all.added.push(...r.added);
    all.removed.push(...r.removed);
    return r.added.length + r.removed.length > 0;
  });
  return all;
}

async function syncTaskAccessOnce(
  db: Firestore,
  projectId: string,
  unique: readonly string[],
): Promise<{ added: string[]; removed: string[] }> {
  const cardRef = db.collection(COL.projectCards).doc(projectId);
  const [project, cardNow] = await db.getAll(db.collection(COL.projects).doc(projectId), cardRef);
  if (!project?.exists) return { added: [], removed: [] };
  const memberIds = strings(project.get('memberIds'));
  const want = new Map<string, boolean>();
  for (const id of unique)
    want.set(id, !memberIds.includes(id) && (await onAnyLiveTask(db, projectId, id)));
  // Already so (hundreds of tasks at once for the same people): no transaction on the card.
  const has = strings(cardNow?.get('taskAccessIds'));
  if (cardNow?.exists && unique.every((id) => has.includes(id) === want.get(id)))
    return { added: [], removed: [] };

  return db.runTransaction(async (tx) => {
    const projectRef = db.collection(COL.projects).doc(projectId);
    const [p, card, people] = await Promise.all([
      tx.get(projectRef),
      tx.get(cardRef),
      readTaskPeople(tx, projectRef),
    ]);
    if (!p.exists) return { added: [], removed: [] };
    const members = strings(p.get('memberIds'));
    const current = strings(card.get('taskAccessIds')).filter((id) => !members.includes(id));
    const set = new Set(current);
    const added: string[] = [];
    const removed: string[] = [];
    for (const [id, has] of want) {
      if (has && !set.has(id) && !members.includes(id)) {
        set.add(id);
        added.push(id);
      } else if (!has && set.has(id)) {
        set.delete(id);
        removed.push(id);
      }
    }
    const next = cardFields(p.data() as DocumentData, [...set].sort(), people);
    if (card.exists && sameCard(card.data() as DocumentData, next)) return { added, removed };
    tx.set(cardRef, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return { added, removed };
  });
}

// ---------------------------------------------------------------- blockers

interface TaskRef {
  projectId: string;
  taskId: string;
}

/**
 * Recompute blockedByIds / openBlockerIds / openBlockerCount of a task from
 * its live "blocked by" relations. Not audited (derived fields).
 */
export async function recomputeBlockers(db: Firestore, ref: TaskRef): Promise<boolean> {
  return untilSettled(() => recomputeBlockersOnce(db, ref));
}

async function recomputeBlockersOnce(db: Firestore, ref: TaskRef): Promise<boolean> {
  const taskRef = tasksCol(db, ref.projectId).doc(ref.taskId);
  const links = await taskRef.collection(COL.links).get();
  const blockers: TaskRef[] = links.docs
    .map((d) => d.data())
    .filter((l) => l.type === 'blocked_by' && l.deletedAt == null)
    .map((l) => ({ projectId: String(l.otherProjectId), taskId: String(l.otherTaskId) }));
  const snaps = blockers.length
    ? await db.getAll(...blockers.map((b) => tasksCol(db, b.projectId).doc(b.taskId)))
    : [];
  const blockedByIds = blockers.map((b) => b.taskId);
  const openBlockerIds = snaps
    .filter(
      (s) =>
        s.exists && isOpenBlocker(s.data() as { statusCategory?: string; deletedAt?: unknown }),
    )
    .map((s) => s.id);
  return db.runTransaction(async (tx) => {
    const task = await tx.get(taskRef);
    if (!task.exists) return false;
    const next = { blockedByIds, openBlockerIds, openBlockerCount: openBlockerIds.length };
    if (
      valuesEqual(task.get('blockedByIds') ?? [], next.blockedByIds) &&
      valuesEqual(task.get('openBlockerIds') ?? [], next.openBlockerIds) &&
      task.get('openBlockerCount') === next.openBlockerCount
    )
      return false;
    tx.update(taskRef, next);
    return true;
  });
}

/** A blocker changed state (done / deleted): recompute every task it blocks. */
export async function fanOutBlockers(db: Firestore, ref: TaskRef): Promise<number> {
  const links = await tasksCol(db, ref.projectId).doc(ref.taskId).collection(COL.links).get();
  let n = 0;
  for (const d of links.docs) {
    const l = d.data();
    if (l.type !== 'blocks' || l.deletedAt != null) continue;
    if (
      await recomputeBlockers(db, {
        projectId: String(l.otherProjectId),
        taskId: String(l.otherTaskId),
      })
    )
      n++;
  }
  return n;
}

// ---------------------------------------------------------------- subtasks

/** subtaskCount / subtaskDoneCount of a parent from its live direct subtasks (E14). */
export async function recomputeSubtaskCounts(
  db: Firestore,
  projectId: string,
  parentId: string,
): Promise<boolean> {
  const parentRef = tasksCol(db, projectId).doc(parentId);
  const live = tasksCol(db, projectId)
    .where('parentId', '==', parentId)
    .where('deletedAt', '==', null);
  return untilSettled(async () => {
    const [all, done, parent] = await Promise.all([
      live.count().get(),
      live.where('statusCategory', '==', 'done').count().get(),
      parentRef.get(),
    ]);
    const subtaskCount = all.data().count;
    const subtaskDoneCount = done.data().count;
    if (
      !parent.exists ||
      (parent.get('subtaskCount') === subtaskCount &&
        parent.get('subtaskDoneCount') === subtaskDoneCount)
    )
      return false;
    await parentRef.update({ subtaskCount, subtaskDoneCount });
    return true;
  });
}

// ---------------------------------------------------------------- relations

export interface TaskNaming {
  exists: boolean;
  title: string | null;
  shortId: string | null;
}

/** Title and short ID of a task, for relation History. */
export async function taskNaming(db: Firestore, ref: TaskRef): Promise<TaskNaming> {
  const [project, task] = await Promise.all([
    db.collection(COL.projects).doc(ref.projectId).get(),
    tasksCol(db, ref.projectId).doc(ref.taskId).get(),
  ]);
  if (!task.exists) return { exists: false, title: null, shortId: null };
  const key = project.get('key') as unknown;
  const num = task.get('number') as unknown;
  return {
    exists: true,
    title: typeof task.get('title') === 'string' ? (task.get('title') as string) : null,
    shortId:
      typeof key === 'string' ? shortTaskId(key, typeof num === 'number' ? num : null) : null,
  };
}

/**
 * Make the other task's relation doc the inverse of this one. Returns false
 * when it already matches (this write is the Function's own echo), the other
 * task does not exist, or this relation has changed since (the event of that
 * change does it). `history` gives the entries to write in the same transaction: a repeated
 * event finds both or neither.
 */
export async function mirrorRelation(
  db: Firestore,
  self: TaskRef,
  relation: DocumentData,
  history: () => Promise<AuditEntry[]>,
): Promise<boolean> {
  const otherTask = tasksCol(db, String(relation.otherProjectId)).doc(String(relation.otherTaskId));
  const otherRef = otherTask.collection(COL.links).doc(relationDocId(self.projectId, self.taskId));
  const ownRef = tasksCol(db, self.projectId)
    .doc(self.taskId)
    .collection(COL.links)
    .doc(relationDocId(String(relation.otherProjectId), String(relation.otherTaskId)));
  return db.runTransaction(async (tx) => {
    const [task, existing, own] = await Promise.all([
      tx.get(otherTask),
      tx.get(otherRef),
      tx.get(ownRef),
    ]);
    // KD-62: a move took this side away before the event came; it has seen to the other side.
    if (!task.exists || !own.exists) return false;
    // KD-85: off because its task is deleted, not removed by a person.
    if (own.get('otherSideHidden') === true || existing.get('otherSideHidden') === true)
      return false;
    if (own.get('type') !== relation.type) return false;
    if ((own.get('deletedAt') == null) !== (relation.deletedAt == null)) return false;
    const type = inverseRelation(relation.type as RelationType);
    const live = relation.deletedAt == null;
    const cur = existing.data();
    if (cur && cur.type === type && (cur.deletedAt == null) === live) return false;
    const entries = await history();
    tx.set(otherRef, {
      type,
      otherProjectId: self.projectId,
      otherTaskId: self.taskId,
      createdBy: (cur?.createdBy ??
        relation.createdBy ??
        relation.lastModifiedBy ??
        null) as unknown,
      createdAt: (cur?.createdAt ?? relation.createdAt ?? FieldValue.serverTimestamp()) as unknown,
      deletedAt: live ? null : ((relation.deletedAt ?? FieldValue.serverTimestamp()) as unknown),
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: (relation.lastModifiedBy ?? null) as unknown,
    });
    for (const e of entries) tx.create(e.ref, e.data);
    return true;
  });
}

// ---------------------------------------------------------------- people

/**
 * A person signed up: make their pending memberships active. onMemberWrite
 * then writes "joined" in each project's History.
 */
export async function activatePendingMemberships(db: Firestore, personId: string): Promise<number> {
  const projects = await db
    .collection(COL.projects)
    .where('memberIds', 'array-contains', personId)
    .get();
  const refs = projects.docs.map((p) => p.ref.collection(COL.members).doc(personId));
  if (refs.length === 0) return 0;
  const members = await db.getAll(...refs);
  const pending = members.filter((m) => m.exists && m.get('state') === 'pending');
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = db.batch();
    for (const m of pending.slice(i, i + BATCH)) batch.update(m.ref, { state: 'active' });
    await batch.commit();
  }
  return pending.length;
}

/** Live tasks the person is assigned to anywhere (for "{name} joined Karyavali"). */
export async function assignedLiveTasks(db: Firestore, personId: string): Promise<TaskRef[]> {
  const snap = await db
    .collectionGroup(COL.tasks)
    .where('assigneeIds', 'array-contains', personId)
    .where('archived', '==', false)
    .where('deletedAt', '==', null)
    .orderBy('updatedAt', 'desc')
    .limit(500)
    .get();
  return snap.docs.map((d) => ({ projectId: d.ref.parent.parent?.id ?? '', taskId: d.id }));
}

/** Keep a deleted comment's text where only its author can read it (A27 revised), while they exist. */
export async function saveDeletedCommentText(
  db: Firestore,
  authorId: string,
  ref: TaskRef & { commentId: string },
  body: string,
): Promise<void> {
  const author = db.collection(COL.people).doc(authorId);
  if (!(await author.get()).exists) return;
  await author
    .collection('deletedComments')
    .doc(deletedCommentDocId(ref.projectId, ref.taskId, ref.commentId))
    .set({ ...ref, body, deletedAt: FieldValue.serverTimestamp() });
}

/**
 * Remove a person from every live task's assignees in a project (removeMember
 * "and unassign"), credited to `actorId` with serverNote member_removed so
 * History reads "(removed from the project)". Returns the number of tasks.
 */
export async function unassignEverywhere(
  db: Firestore,
  projectId: string,
  personId: string,
  actorId: string,
): Promise<number> {
  const snap = await tasksCol(db, projectId)
    .where('responsibleIds', 'array-contains', personId)
    .where('deletedAt', '==', null)
    .get();
  const docs = snap.docs.filter((d) => strings(d.get('assigneeIds')).includes(personId));
  for (let i = 0; i < docs.length; i += BATCH) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + BATCH)) {
      const left = strings(d.get('assigneeIds')).filter((id) => id !== personId);
      const creator = d.get('creatorId') as unknown;
      batch.update(d.ref, {
        assigneeIds: left,
        responsibleIds: left.length > 0 ? left : typeof creator === 'string' ? [creator] : [],
        lastModifiedBy: actorId,
        updatedAt: FieldValue.serverTimestamp(),
        serverNote: { code: 'member_removed', at: FieldValue.serverTimestamp() },
        // M4: one settings action changing many tasks never starts rules (A91).
        serverWrite: {
          kind: 'bulk',
          id: `member_removed_${projectId}_${personId}_${Date.now()}`,
          reason: 'member_removed',
        },
      });
    }
    await batch.commit();
  }
  return docs.length;
}
