/** Firestore I/O for task integrity: cascades over subtasks and project-wide task updates. */
import {
  FieldValue,
  type DocumentReference,
  type Firestore,
  type QuerySnapshot,
} from 'firebase-admin/firestore';
import { COL, inheritedIdsOf, type Column, type ServerWriteStamp } from '@karyavali/shared';

/**
 * M4: stamp of a write that changes many tasks from one settings action
 * (12B.7, A91). Such writes never start rules; History still credits the
 * person (lastModifiedBy).
 */
export function bulkStamp(reason: string, key: string): ServerWriteStamp {
  return { kind: 'bulk', id: `${reason}_${key}`.slice(0, 300), reason };
}
import { valuesEqual } from '../lib/equality';

const BATCH = 400;

function tasksCol(db: Firestore, projectId: string) {
  return db.collection(COL.projects).doc(projectId).collection(COL.tasks);
}

/** Apply updates in batches of at most 400 writes. */
async function updateAll(
  db: Firestore,
  updates: { ref: DocumentReference; data: Record<string, unknown> }[],
): Promise<number> {
  for (let i = 0; i < updates.length; i += BATCH) {
    const batch = db.batch();
    for (const u of updates.slice(i, i + BATCH)) batch.update(u.ref, u.data);
    await batch.commit();
  }
  return updates.length;
}

/**
 * Soft-delete every live descendant of `taskId` (ancestorIds contains it),
 * marking `deletedWith` so a restore brings back exactly these. Attributed to
 * the person who deleted the ancestor.
 */
export async function cascadeDelete(
  db: Firestore,
  projectId: string,
  taskId: string,
  actorId: string,
): Promise<number> {
  const snap = await tasksCol(db, projectId).where('ancestorIds', 'array-contains', taskId).get();
  const updates = snap.docs
    .filter((d) => d.get('deletedAt') == null)
    .map((d) => ({
      ref: d.ref,
      data: {
        deletedAt: FieldValue.serverTimestamp(),
        deletedWith: taskId,
        lastModifiedBy: actorId,
        updatedAt: FieldValue.serverTimestamp(),
      },
    }));
  return updateAll(db, updates);
}

/** Restore the descendants that were deleted together with `taskId`. */
export async function cascadeRestore(
  db: Firestore,
  projectId: string,
  taskId: string,
  actorId: string,
): Promise<number> {
  const snap = await tasksCol(db, projectId).where('ancestorIds', 'array-contains', taskId).get();
  const updates = snap.docs
    .filter((d) => d.get('deletedWith') === taskId)
    .map((d) => ({
      ref: d.ref,
      data: {
        deletedAt: null,
        deletedWith: null,
        lastModifiedBy: actorId,
        updatedAt: FieldValue.serverTimestamp(),
      },
    }));
  return updateAll(db, updates);
}

/**
 * Give direct children (live, archived and deleted) ancestorIds = parent's + parent id, and
 * inheritedIds = the people assigned to the parent or above it (KD-77). Their own trigger runs
 * then pass it on to grandchildren. Not audited (derived fields).
 *
 * The parent is read here, not taken from the event: events can arrive out of order, and someone
 * unassigned must not get back in through a late one. A child that still ends up with an old
 * value is put right by its own trigger, which reads the parent again.
 */
export async function updateChildren(
  db: Firestore,
  projectId: string,
  taskId: string,
): Promise<number> {
  const [parent, children] = await Promise.all([
    tasksCol(db, projectId).doc(taskId).get(),
    tasksCol(db, projectId).where('parentId', '==', taskId).get(),
  ]);
  if (!parent.exists || children.empty) return 0;
  const strings = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
  const ancestorIds = [...strings(parent.get('ancestorIds')), taskId];
  const inheritedIds = inheritedIdsOf({
    assigneeIds: strings(parent.get('assigneeIds')),
    inheritedIds: strings(parent.get('inheritedIds')),
  });
  const updates = children.docs.flatMap((d) => {
    const data: Record<string, unknown> = {};
    if (!valuesEqual(d.get('ancestorIds'), ancestorIds)) data.ancestorIds = ancestorIds;
    if (!valuesEqual(d.get('inheritedIds') ?? [], inheritedIds)) data.inheritedIds = inheritedIds;
    return Object.keys(data).length ? [{ ref: d.ref, data }] : [];
  });
  return updateAll(db, updates);
}

/**
 * Move every task (live, archived, deleted) out of a deleted Status. The
 * move is attributed to the owner who deleted the Status, so History reads
 * "{owner} moved this from Doing to To do".
 */
export async function moveTasksOutOfColumn(
  db: Firestore,
  projectId: string,
  columnId: string,
  target: Column,
  actorId: string,
  eventKey = `${Date.now()}`,
): Promise<number> {
  const snap = await tasksCol(db, projectId).where('columnId', '==', columnId).get();
  return updateAll(
    db,
    snap.docs.map((d) => ({
      ref: d.ref,
      data: {
        columnId: target.id,
        statusCategory: target.category,
        lastModifiedBy: actorId,
        updatedAt: FieldValue.serverTimestamp(),
        serverWrite: bulkStamp('status_deleted', `${eventKey}_${columnId}`),
      },
    })),
  );
}

/** After a Status changes type, its tasks take the new statusCategory (not audited). */
export async function retypeColumnTasks(
  db: Firestore,
  projectId: string,
  column: Column,
  eventKey = `${Date.now()}`,
): Promise<number> {
  const snap: QuerySnapshot = await tasksCol(db, projectId)
    .where('columnId', '==', column.id)
    .get();
  return updateAll(
    db,
    snap.docs
      .filter((d) => d.get('statusCategory') !== column.category)
      .map((d) => ({
        ref: d.ref,
        data: {
          statusCategory: column.category,
          serverWrite: bulkStamp('status_retyped', `${eventKey}_${column.id}`),
        },
      })),
  );
}

/** Remove a deleted tag from every task, attributed to the owner who deleted it. */
export async function removeTagFromTasks(
  db: Firestore,
  projectId: string,
  tagId: string,
  actorId: string,
  eventKey = `${Date.now()}`,
): Promise<number> {
  const snap = await tasksCol(db, projectId).where('tagIds', 'array-contains', tagId).get();
  return updateAll(
    db,
    snap.docs.map((d) => ({
      ref: d.ref,
      data: {
        tagIds: FieldValue.arrayRemove(tagId),
        lastModifiedBy: actorId,
        updatedAt: FieldValue.serverTimestamp(),
        serverWrite: bulkStamp('tag_deleted', `${eventKey}_${tagId}`),
      },
    })),
  );
}
