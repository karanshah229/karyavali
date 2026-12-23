/** Firestore operations on projects: Personal project, memberIds sync, short numbers. */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  DEFAULT_ASSIGNEE_CREATOR,
  defaultColumns,
  PERSONAL_PROJECT_KEY,
  personalProjectId,
  type Locale,
} from '@karyavali/shared';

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
 */
export async function syncMemberIds(db: Firestore, projectId: string): Promise<string[] | null> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  return db.runTransaction(async (tx) => {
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
    if (same) return null;
    const assignee = projectSnap.get('defaultAssignee') as unknown;
    const left =
      typeof assignee === 'string' &&
      assignee !== DEFAULT_ASSIGNEE_CREATOR &&
      !ids.includes(assignee);
    tx.update(projectRef, { memberIds: ids, ...(left ? { defaultAssignee: null } : {}) });
    return ids;
  });
}

/** Give a task the next short number of its project, once. Returns the number or null. */
export async function assignTaskNumber(
  db: Firestore,
  projectId: string,
  taskId: string,
): Promise<number | null> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  const taskRef = projectRef.collection(COL.tasks).doc(taskId);
  return db.runTransaction(async (tx) => {
    const [projectSnap, taskSnap] = await Promise.all([tx.get(projectRef), tx.get(taskRef)]);
    if (!projectSnap.exists || !taskSnap.exists) return null;
    if (typeof taskSnap.get('number') === 'number') return null;
    const next = projectSnap.get('nextNumber') as unknown;
    const n = typeof next === 'number' && Number.isInteger(next) && next >= 1 ? next : 1;
    tx.update(taskRef, { number: n });
    tx.update(projectRef, { nextNumber: n + 1 });
    return n;
  });
}
