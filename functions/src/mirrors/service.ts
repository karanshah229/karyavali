/**
 * Firestore I/O for Linked tasks (mirrors, M3). Decisions live in ./plan.ts.
 *
 * - A Linked task is found from its original with the collection-group
 *   single-field index on `source.taskId` (and `source.projectId` for a
 *   whole project); only Linked tasks have `source`.
 * - The original's History never names the holder project (A48).
 * - `mirrorCount` on the original counts its live, not deleted Linked tasks;
 *   `mirrorTotal` also counts stopped ones (so a change that could resume one
 *   knows to look).
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import { COL, type Column, type TaskSource } from '@karyavali/shared';
import type { Actor, AuditDraft, DocData } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { projectInfo } from '../tasks/integrity';
import { deliver, throwIfUndelivered } from '../notify/service';
import {
  adderCanSee,
  mirrorCategoryFix,
  mirrorRefusal,
  planMirrorPlacement,
  planMirrorRefresh,
} from './plan';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;
const SYSTEM: Actor = { actorId: null, actorKind: 'system' };

const taskRef = (db: Firestore, p: string, t: string) =>
  db.collection(COL.projects).doc(p).collection(COL.tasks).doc(t);

/** Linked tasks of one original (any holder project, any state). */
export async function mirrorsOfSource(
  db: Firestore,
  source: TaskSource,
): Promise<QueryDocumentSnapshot[]> {
  const snap = await db
    .collectionGroup(COL.tasks)
    .where('source.taskId', '==', source.taskId)
    .get();
  return snap.docs.filter(
    (d) => d.get('kind') === 'mirror' && d.get('source.projectId') === source.projectId,
  );
}

/** People who added a live Linked task of this original (A49 status recipients). */
export async function liveMirrorAdders(db: Firestore, source: TaskSource): Promise<string[]> {
  const docs = await mirrorsOfSource(db, source);
  const ids = docs
    .filter((d) => d.get('linkState') !== 'frozen' && d.get('deletedAt') == null)
    .map((d) => d.get('creatorId') as unknown)
    .filter((x): x is string => typeof x === 'string' && !!x);
  return [...new Set(ids)];
}

class ProjectCache {
  private readonly map = new Map<string, Promise<DocumentData | null>>();
  constructor(private readonly db: Firestore) {}
  get(projectId: string): Promise<DocumentData | null> {
    let hit = this.map.get(projectId);
    if (!hit) {
      hit = this.db
        .collection(COL.projects)
        .doc(projectId)
        .get()
        .then((s) => s.data() ?? null);
      this.map.set(projectId, hit);
    }
    return hit;
  }
  set(projectId: string, data: DocumentData | null): void {
    this.map.set(projectId, Promise.resolve(data));
  }
}

function holderOf(doc: QueryDocumentSnapshot): string {
  return doc.ref.parent.parent?.id ?? '';
}

function columnsOf(project: DocumentData | null): Column[] {
  return projectInfo(project).columns;
}

/** "{task} stopped updating in {project}" to the adder (never the person who caused it). */
async function tellFrozen(
  db: Firestore,
  mirror: QueryDocumentSnapshot | { id: string; data: DocData; holderId: string },
  reason: 'deleted' | 'no_access',
  holder: DocumentData | null,
  actorId: string | null,
  eventKey: string,
  retried: boolean,
): Promise<void> {
  const data: DocData = 'ref' in mirror ? mirror.data() : mirror.data;
  const holderId = 'ref' in mirror ? holderOf(mirror) : mirror.holderId;
  const adder = data.creatorId;
  if (typeof adder !== 'string' || !adder || adder === actorId) return;
  const told = await deliver(
    db,
    [
      {
        type: 'mirror_frozen',
        recipientId: adder,
        actorId: null,
        projectId: holderId,
        taskId: mirror.id,
        meta: {
          taskTitle: typeof data.title === 'string' ? data.title : null,
          shortId: null,
          projectName: typeof holder?.name === 'string' ? holder.name : null,
          frozenReason: reason,
        },
      },
    ],
    { eventKey: `${eventKey}_frozen_${holderId}_${mirror.id}` },
  ).catch((err: unknown) => {
    if (retried) throw err;
    logger.error('mirror frozen notification failed', { mirror: mirror.id, error: String(err) });
    return [];
  });
  if (retried) throwIfUndelivered(told);
}

/** Keep `mirrorCount` (live, not deleted Linked tasks) on the original. */
export async function recountMirrors(db: Firestore, source: TaskSource): Promise<number> {
  const docs = await mirrorsOfSource(db, source);
  const alive = docs.filter((d) => d.get('deletedAt') == null);
  const n = alive.filter((d) => d.get('linkState') !== 'frozen').length;
  const total = alive.length;
  const ref = taskRef(db, source.projectId, source.taskId);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || isSet(s.get('movedTo'))) return;
    const update: Record<string, number> = {};
    if ((s.get('mirrorCount') ?? 0) !== n) update.mirrorCount = n;
    if ((s.get('mirrorTotal') ?? 0) !== total) update.mirrorTotal = total;
    if (Object.keys(update).length) tx.update(ref, update);
  });
  return n;
}

/**
 * Refresh every Linked task of an original after it changed (title, status,
 * due date, number, archived, deleted, assignees) or its project changed
 * (name, colour, key, archived, members, Statuses).
 */
export async function refreshMirrorsOf(
  db: Firestore,
  input: {
    source: TaskSource;
    sourceData: DocData | null;
    sourceProject: DocData | null;
    actorId: string | null;
    eventKey: string;
    mirrors?: QueryDocumentSnapshot[];
    cache?: ProjectCache;
    /** The caller's event comes again after an error: throw when someone could not be told. */
    retried?: boolean;
  },
): Promise<{ refreshed: number; live: number }> {
  const mirrors = input.mirrors ?? (await mirrorsOfSource(db, input.source));
  if (mirrors.length === 0) return { refreshed: 0, live: 0 };
  const cache = input.cache ?? new ProjectCache(db);
  let refreshed = 0;
  let live = 0;
  for (const m of mirrors) {
    const holder = await cache.get(holderOf(m));
    const plan = planMirrorRefresh({
      mirror: m.data(),
      source: input.sourceData,
      sourceProject: input.sourceProject,
      holderColumns: columnsOf(holder),
      now: FieldValue.serverTimestamp(),
    });
    if (plan.live && m.get('deletedAt') == null) live++;
    if (!plan.update) continue;
    // Told first (once per event): after a stop here the repeated event still finds it to do.
    if (plan.froze && m.get('deletedAt') == null)
      await tellFrozen(db, m, plan.froze, holder, input.actorId, input.eventKey, !!input.retried);
    await m.ref.update(plan.update);
    refreshed++;
  }
  await recountMirrors(db, input.source);
  return { refreshed, live };
}

/** A project changed: refresh the Linked tasks of all its tasks. */
export async function refreshMirrorsOfProject(
  db: Firestore,
  projectId: string,
  project: DocData | null,
  eventKey: string,
  retried = false,
): Promise<number> {
  const snap = await db.collectionGroup(COL.tasks).where('source.projectId', '==', projectId).get();
  const byTask = new Map<string, QueryDocumentSnapshot[]>();
  for (const d of snap.docs) {
    if (d.get('kind') !== 'mirror') continue;
    const t = d.get('source.taskId') as unknown;
    if (typeof t === 'string') byTask.set(t, [...(byTask.get(t) ?? []), d]);
  }
  const cache = new ProjectCache(db);
  let n = 0;
  for (const [taskId, mirrors] of byTask) {
    const source = await taskRef(db, projectId, taskId).get();
    const r = await refreshMirrorsOf(db, {
      source: { projectId, taskId },
      sourceData: source.data() ?? null,
      sourceProject: project,
      actorId: null,
      eventKey,
      mirrors,
      cache,
      retried,
    });
    n += r.refreshed;
  }
  return n;
}

function originalDraft(type: 'mirror_added' | 'mirror_removed', restored = false): AuditDraft {
  return {
    type,
    field: null,
    old: null,
    new: null,
    meta: { side: 'original', ...(restored ? { restored: true } : {}) },
  };
}

/**
 * onTaskWrite for a Linked task in the holder project:
 * - create / restore: check the original and the adder's access (refused:
 *   soft delete with serverNote `mirror_denied`, or `mirror_duplicate` when
 *   the project already shows this original), then take the real snapshot
 *   and placement; "added this to another project" on the original;
 * - removed by the holder: "removed this from another project" on the original;
 * - any other write: keep statusCategory = its status's type and, while live,
 *   only statuses of the original's type.
 */
export async function handleMirrorWrite(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    before: DocData | null;
    after: DocData | null;
    project: DocData | null;
  },
): Promise<void> {
  const { before, after, projectId, taskId } = input;
  if (!after) return;
  const ref = taskRef(db, projectId, taskId);
  // As it is now: a late event must not write over newer changes.
  const now = (await ref.get()).data();
  if (!now) return;
  const source = after.source as TaskSource | undefined;
  const columns = columnsOf(input.project);
  const note = (after.serverNote as { code?: string } | null | undefined)?.code;
  const created = !before;
  const restored = !!before && isSet(before.deletedAt) && !isSet(after.deletedAt);
  const removed = !!before && !isSet(before.deletedAt) && isSet(after.deletedAt);

  if (!source || typeof source.projectId !== 'string' || typeof source.taskId !== 'string') {
    if (created && !isSet(now.deletedAt))
      await ref.update({
        deletedAt: FieldValue.serverTimestamp(),
        serverNote: { code: 'mirror_denied', at: FieldValue.serverTimestamp() },
      });
    return;
  }

  if ((created && !isSet(after.deletedAt)) || restored) {
    const [srcSnap, srcProject] = await Promise.all([
      taskRef(db, source.projectId, source.taskId).get(),
      db.collection(COL.projects).doc(source.projectId).get(),
    ]);
    const sourceData = srcSnap.data() ?? null;
    const sourceProject = srcProject.data() ?? null;
    let refusal: string | null = mirrorRefusal({
      holderProjectId: projectId,
      mirror: after,
      source: sourceData,
      sourceProject,
    });
    const dupes = await db
      .collection(COL.projects)
      .doc(projectId)
      .collection(COL.tasks)
      .where('source.taskId', '==', source.taskId)
      .get();
    if (
      dupes.docs.some(
        (d) =>
          d.id !== taskId &&
          d.get('kind') === 'mirror' &&
          d.get('source.projectId') === source.projectId &&
          d.get('deletedAt') == null,
      )
    )
      refusal = 'duplicate';
    // Refused by an earlier run of this event, or removed since: nothing to place.
    const gone = isSet(now.deletedAt);
    if (refusal && (created || refusal === 'duplicate' || refusal === 'same_project')) {
      if (gone) return;
      await ref.update({
        deletedAt: FieldValue.serverTimestamp(),
        serverNote: {
          code: refusal === 'duplicate' ? 'mirror_duplicate' : 'mirror_denied',
          at: FieldValue.serverTimestamp(),
        },
      });
      logger.info('linked task refused', { projectId, taskId, refusal });
      return;
    }
    const plan = planMirrorRefresh({
      mirror: now,
      source: sourceData,
      sourceProject,
      holderColumns: columns,
      now: FieldValue.serverTimestamp(),
    });
    // A server move keeps its serverNote, so History never credits the adder with it.
    if (plan.update && !gone) await ref.update(plan.update);
    if (sourceData && !refusal) {
      const adder = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
      await writeAuditEvents(
        db,
        source.projectId,
        source.taskId,
        `${input.eventId}_src`,
        { actorId: adder, actorKind: adder ? 'user' : 'system' },
        [originalDraft('mirror_added', restored)],
      );
    }
    await recountMirrors(db, source);
    return;
  }

  if (removed && note !== 'mirror_denied' && note !== 'mirror_duplicate') {
    const [srcSnap, srcProject] = await Promise.all([
      taskRef(db, source.projectId, source.taskId).get(),
      db.collection(COL.projects).doc(source.projectId).get(),
    ]);
    const remover = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
    if (srcSnap.exists && !isSet(srcSnap.get('movedTo'))) {
      const sees = adderCanSee(remover, srcSnap.data() ?? null, srcProject.data() ?? null);
      await writeAuditEvents(
        db,
        source.projectId,
        source.taskId,
        `${input.eventId}_src`,
        sees ? { actorId: remover, actorKind: 'user' } : SYSTEM,
        [originalDraft('mirror_removed')],
      );
    }
    await recountMirrors(db, source);
    return;
  }

  if (isSet(now.deletedAt)) return;
  const fix: Record<string, unknown> = {};
  const category = mirrorCategoryFix(now, columns);
  if (category) fix.statusCategory = category;
  const move = planMirrorPlacement(now, columns, null);
  if (move)
    Object.assign(fix, move, {
      serverNote: { code: 'mirror_synced', at: FieldValue.serverTimestamp() },
    });
  if (Object.keys(fix).length) await ref.update(fix);
}

/**
 * The original repeated: its live Linked tasks now show the next task (A51).
 * First the source moves (History "followed the next repeat"), then the
 * refresh follows the new status type.
 */
export async function followNextRepeat(
  db: Firestore,
  from: TaskSource,
  to: TaskSource,
  eventKey: string,
): Promise<number> {
  const mirrors = (await mirrorsOfSource(db, from)).filter(
    (d) => d.get('linkState') !== 'frozen' && d.get('deletedAt') == null,
  );
  // None left here: they may have moved in an earlier run that stopped before the refresh.
  if (mirrors.length === 0 && (await mirrorsOfSource(db, to)).length === 0) return 0;
  for (const m of mirrors)
    await m.ref.update({
      source: { projectId: to.projectId, taskId: to.taskId },
      serverNote: { code: 'mirror_followed_repeat', at: FieldValue.serverTimestamp() },
    });
  const [next, project] = await Promise.all([
    taskRef(db, to.projectId, to.taskId).get(),
    db.collection(COL.projects).doc(to.projectId).get(),
  ]);
  await refreshMirrorsOf(db, {
    source: to,
    sourceData: next.data() ?? null,
    sourceProject: project.data() ?? null,
    actorId: null,
    eventKey,
  });
  await recountMirrors(db, from);
  return mirrors.length;
}

/**
 * The original moved to another project (moveTask): every Linked task now
 * points at its new home (A51). One that would sit in the original's own new
 * project is removed (a Linked task never shares the original's project).
 */
export async function repointMirrorsForMove(
  db: Firestore,
  from: TaskSource,
  to: TaskSource,
): Promise<number> {
  const mirrors = await mirrorsOfSource(db, from);
  for (const m of mirrors) {
    const update: Record<string, unknown> = {
      source: { projectId: to.projectId, taskId: to.taskId },
    };
    if (holderOf(m) === to.projectId && m.get('deletedAt') == null) {
      update.deletedAt = FieldValue.serverTimestamp();
      update.serverNote = { code: 'mirror_denied', at: FieldValue.serverTimestamp() };
    }
    await m.ref.update(update);
  }
  return mirrors.length;
}
