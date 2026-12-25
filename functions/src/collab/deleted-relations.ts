/**
 * KD-85: a relation to a deleted task is not shown, and comes back when the task is restored.
 *
 * The doc on the OTHER task gets `deletedAt`, as if the relation was removed: everything that
 * reads relations (the app, Blocked, exports) already leaves those out, and someone who can't see
 * the deleted task can't tell the two apart. The doc on the deleted task stays live and gets
 * `otherSideHidden`, which only people who can see that task can read: it tells a restore what to
 * bring back. With both tasks deleted, one of the two docs keeps the relation that way.
 *
 * Always worked out from the documents as they are now, so an event may come twice or late.
 */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { COL, paths, relationDocId, type TaskSource } from '@karyavali/shared';
import { recomputeBlockers } from './service';

const PARALLEL = 10;

/** One side: is its task deleted, and its relation doc. */
export interface Side {
  deleted: boolean;
  live: boolean;
  /** `otherSideHidden`: the doc on the other task is off because this side's task is deleted. */
  hides: boolean;
}

type SideState = Pick<Side, 'live' | 'hides'>;

/** What both docs should be. One live side alone is a change on its way: onRelationWrite does it. */
export function planPair(a: Side, b: Side): [SideState, SideState] {
  let [x, y]: [SideState, SideState] = [
    { live: a.live, hides: a.hides },
    { live: b.live, hides: b.hides },
  ];
  // Restored: both are live again, unless the other task is deleted (below).
  if ((x.hides && !a.deleted) || (y.hides && !b.deleted))
    [x, y] = [
      { live: true, hides: false },
      { live: true, hides: false },
    ];
  if (x.live && y.live) {
    if (a.deleted)
      [x, y] = [
        { live: true, hides: true },
        { live: false, hides: false },
      ];
    else if (b.deleted)
      [x, y] = [
        { live: false, hides: false },
        { live: true, hides: true },
      ];
  }
  return [x, y];
}

export function sideOf(task: DocumentData, link: DocumentData | undefined): Side {
  return {
    deleted: task.deletedAt != null,
    live: !!link && link.deletedAt == null,
    hides: link?.otherSideHidden === true,
  };
}

/** The fields to change on a relation doc, or null when it is right. */
function patchOf(is: Side, want: SideState): DocumentData | null {
  if (is.live === want.live && is.hides === want.hides) return null;
  return {
    ...(is.live === want.live
      ? {}
      : { deletedAt: want.live ? null : FieldValue.serverTimestamp() }),
    ...(is.hides === want.hides
      ? {}
      : { otherSideHidden: want.hides ? true : FieldValue.delete() }),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

const linkRef = (db: Firestore, of: TaskSource, to: TaskSource) =>
  db.doc(paths.link(of.projectId, of.taskId, relationDocId(to.projectId, to.taskId)));

export async function anyDeleted(db: Firestore, ...tasks: TaskSource[]): Promise<boolean> {
  const snaps = await db.getAll(...tasks.map((t) => db.doc(paths.task(t.projectId, t.taskId))));
  return snaps.some((s) => s.get('deletedAt') != null);
}

/** Put both docs of a relation right. A task that is moving or not there is left to its own code. */
export async function settleRelation(
  db: Firestore,
  a: TaskSource,
  b: TaskSource,
): Promise<boolean> {
  const refs = [linkRef(db, a, b), linkRef(db, b, a)] as const;
  return db.runTransaction(async (tx) => {
    const [taskA, taskB, linkA, linkB] = await tx.getAll(
      db.doc(paths.task(a.projectId, a.taskId)),
      db.doc(paths.task(b.projectId, b.taskId)),
      ...refs,
    );
    const [ta, tb] = [taskA?.data(), taskB?.data()];
    if (!ta || !tb || ta.movedTo != null || tb.movedTo != null) return false;
    if (!linkA?.exists || !linkB?.exists) return false;
    const is = [sideOf(ta, linkA.data()), sideOf(tb, linkB.data())] as const;
    const want = planPair(...is);
    const patches = [patchOf(is[0], want[0]), patchOf(is[1], want[1])];
    patches.forEach((p, i) => p && tx.update(refs[i as 0 | 1], p));
    return patches.some(Boolean);
  });
}

/** A task was deleted or restored: each of its relations follows. */
export async function settleRelationsOf(db: Firestore, task: TaskSource): Promise<number> {
  const { docs } = await db
    .collection(`${paths.task(task.projectId, task.taskId)}/${COL.links}`)
    .get();
  const mine = docs.map((d) => d.data()).filter((l) => l.deletedAt == null);
  let n = 0;
  for (let i = 0; i < mine.length; i += PARALLEL) {
    const changed = await Promise.all(
      mine.slice(i, i + PARALLEL).map((l) =>
        settleRelation(db, task, {
          projectId: String(l.otherProjectId),
          taskId: String(l.otherTaskId),
        }),
      ),
    );
    n += changed.filter(Boolean).length;
  }
  return n;
}

/**
 * A relation doc is gone for good. When its task is too, nothing is left to restore: the doc on
 * the other task goes as well. (A move also deletes relation docs, but leaves a task there.)
 */
export async function dropOrphan(
  db: Firestore,
  gone: TaskSource,
  other: TaskSource,
): Promise<boolean> {
  const ref = linkRef(db, other, gone);
  const dropped = await db.runTransaction(async (tx) => {
    const [task, own, link] = await tx.getAll(
      db.doc(paths.task(gone.projectId, gone.taskId)),
      linkRef(db, gone, other),
      ref,
    );
    if (task?.exists || own?.exists || !link?.exists) return false;
    tx.delete(ref);
    return true;
  });
  if (dropped) await recomputeBlockers(db, other);
  return dropped;
}

/**
 * A task is gone for good. Its relation docs may have gone before it, with their events come too
 * early for `dropOrphan`, so the other sides are looked up (index: `links.otherTaskId`, collection
 * group). One that still has its own side is left to the event of that doc.
 */
export async function dropOrphansOf(db: Firestore, gone: TaskSource): Promise<number> {
  const { docs } = await db
    .collectionGroup(COL.links)
    .where('otherTaskId', '==', gone.taskId)
    .get();
  let n = 0;
  for (const d of docs) {
    const task = d.ref.parent.parent;
    const projectId = task?.parent.parent?.id;
    if (!task || !projectId || d.get('otherProjectId') !== gone.projectId) continue;
    if (await dropOrphan(db, gone, { projectId, taskId: task.id })) n++;
  }
  return n;
}
