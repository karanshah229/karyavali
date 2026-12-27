/** Firestore operations on projects: Personal project, memberIds sync, short numbers. */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  DEFAULT_ASSIGNEE_CREATOR,
  defaultColumns,
  PERSONAL_PROJECT_KEY,
  personalProjectId,
  type Locale,
} from '@karyavali/shared';

import { valuesEqual } from '../lib/equality';

export const PERSONAL_PROJECT_NAME = 'Personal';

/**
 * Create the person's Personal project once (deterministic id, so retries and
 * duplicate trigger deliveries never create a second one). Returns true if it
 * was created by this call. `locale` (the person's app language) names the default statuses.
 */
export async function ensurePersonalProject(
  db: Firestore,
  personId: string,
  locale: Locale = 'en',
): Promise<boolean> {
  const projectRef = db.collection(COL.projects).doc(personalProjectId(personId));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(projectRef);
    if (snap.exists) return false;
    const now = FieldValue.serverTimestamp();
    tx.create(projectRef, {
      name: PERSONAL_PROJECT_NAME,
      description: null,
      color: null,
      avatar: null,
      key: PERSONAL_PROJECT_KEY,
      nextNumber: 1,
      ownerId: personId,
      memberIds: [personId],
      columns: defaultColumns(locale),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      personal: true,
      createdAt: now,
      updatedAt: now,
      lastModifiedBy: personId,
    });
    tx.create(projectRef.collection(COL.members).doc(personId), {
      role: 'owner',
      state: 'active',
      addedBy: personId,
      addedAt: now,
      via: 'creator',
    });
    return true;
  });
}

/**
 * Recompute projects/{p}.memberIds from the members subcollection. A Default assignee who is
 * no longer one of the people is cleared in the same write (KD-41: new tasks start with no one).
 * An approver is not (KD-94): `cannotApprove` says who of the people can't approve (Viewers, not on
 * Karyavali yet), and the Owner does it for them. Missing: everyone can, or nobody was noted yet.
 *
 * `couldApprove`: someone whose role or state this follows, and who could until now. A first list
 * that has them is written after one without them, so that it reads as the change it is.
 */
export async function syncMemberIds(
  db: Firestore,
  projectId: string,
  couldApprove: string | null = null,
): Promise<string[] | null> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  let again = false;
  const synced = await db.runTransaction(async (tx) => {
    again = false;
    const [projectSnap, membersSnap] = await Promise.all([
      tx.get(projectRef),
      tx.get(projectRef.collection(COL.members)),
    ]);
    if (!projectSnap.exists) return null;
    const ids = membersSnap.docs.map((d) => d.id).sort();
    const current = projectSnap.get('memberIds') as unknown;
    const same =
      Array.isArray(current) &&
      current.length === ids.length &&
      [...(current as string[])].sort().every((v, i) => v === ids[i]);
    const cannotApprove = membersSnap.docs
      .filter((d) => !approves(d.data()))
      .map((d) => d.id)
      .sort();
    const listed = projectSnap.get('cannotApprove') as string[] | undefined;
    again = !listed && !!couldApprove && cannotApprove.includes(couldApprove);
    const list = again ? cannotApprove.filter((id) => id !== couldApprove) : cannotApprove;
    const sameList = !again && valuesEqual(listed ?? [], list);
    if (same && sameList) return null;
    const assignee = projectSnap.get('defaultAssignee') as unknown;
    const left =
      typeof assignee === 'string' &&
      assignee !== DEFAULT_ASSIGNEE_CREATOR &&
      !ids.includes(assignee);
    tx.update(projectRef, {
      ...(same ? {} : { memberIds: ids }),
      ...(sameList ? {} : { cannotApprove: list }),
      ...(left ? { defaultAssignee: null } : {}),
    });
    return ids;
  });
  return again ? syncMemberIds(db, projectId) : synced;
}

/** Can this member approve tasks (KD-94)? As in firestore.rules. */
export const approves = (member: DocumentData): boolean =>
  member.state === 'active' && ['owner', 'member'].includes(String(member.role));

interface Waiting {
  taskId: string;
  done: (number: number | null) => void;
  failed: (err: unknown) => void;
}

/** Tasks numbered in one transaction. */
const NUMBER_GROUP = 200;
/** Per project: tasks of this instance waiting for a number while a transaction runs. */
const WAITING = new Map<string, Waiting[]>();

/**
 * Give a task the next short number of its project, once. Returns the number, or null when it
 * has one already or is gone. Every number comes from the project's one counter, so tasks that
 * are saved together are numbered together: while one transaction runs, the others wait here and
 * the next one takes them all.
 */
export function assignTaskNumber(
  db: Firestore,
  projectId: string,
  taskId: string,
): Promise<number | null> {
  return new Promise((done, failed) => {
    const waiting = WAITING.get(projectId);
    const entry = { taskId, done, failed };
    if (waiting) waiting.push(entry);
    else {
      WAITING.set(projectId, [entry]);
      void numberWaiting(db, projectId);
    }
  });
}

async function numberWaiting(db: Firestore, projectId: string): Promise<void> {
  for (;;) {
    const group = WAITING.get(projectId)?.splice(0, NUMBER_GROUP) ?? [];
    if (group.length === 0) {
      WAITING.delete(projectId);
      return;
    }
    try {
      const numbers = await numberTasks(
        db,
        projectId,
        group.map((w) => w.taskId),
      );
      for (const w of group) {
        w.done(numbers.get(w.taskId) ?? null);
        numbers.delete(w.taskId); // Asked for twice: the second gets null, as if it came later.
      }
    } catch (err) {
      for (const w of group) w.failed(err);
    }
  }
}

/** The next numbers for these tasks, in one transaction. Tasks that have one, or that moved away, are left out. */
async function numberTasks(
  db: Firestore,
  projectId: string,
  taskIds: readonly string[],
): Promise<Map<string, number>> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  const refs = [...new Set(taskIds)].map((id) => projectRef.collection(COL.tasks).doc(id));
  return db.runTransaction(async (tx) => {
    const [project, ...tasks] = await tx.getAll(projectRef, ...refs, {
      fieldMask: ['number', 'nextNumber', 'movedTo'],
    });
    const numbers = new Map<string, number>();
    if (!project?.exists) return numbers;
    const next = project.get('nextNumber') as unknown;
    let n = typeof next === 'number' && Number.isInteger(next) && next >= 1 ? next : 1;
    for (const task of tasks) {
      if (!task.exists || typeof task.get('number') === 'number' || task.get('movedTo')) continue;
      numbers.set(task.id, n);
      tx.update(task.ref, { number: n });
      n++;
    }
    if (numbers.size) tx.update(projectRef, { nextNumber: n });
    return numbers;
  });
}
