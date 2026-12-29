/**
 * Repeats (M3, ux-spec 12A.14, E53): when a repeating task enters a Done
 * status, create the next task once. Deterministic ids (`{seriesId}_r{n}`,
 * subtasks `{nextId}_s{hash}`) make retries and re-completion idempotent:
 * `recurrence.nextTaskId` is set on the completed task, so completing it
 * again creates nothing; reopening it keeps the next one.
 */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  followingRecurrence,
  planNextRepeat,
  recurrenceNextTaskId,
  shortTaskId,
  sortColumns,
  type Recurrence,
} from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { followNextRepeat } from '../mirrors/service';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

function ms(v: unknown): number | null {
  return v instanceof Timestamp ? v.toMillis() : null;
}

/** Did this write complete a repeating task that has not spawned yet? */
export function shouldSpawnRepeat(before: DocData | null, after: DocData | null): boolean {
  if (!before || !after || after.kind === 'mirror') return false;
  if (isSet(after.deletedAt) || isSet(after.movedTo)) return false;
  if (before.statusCategory === 'done' || after.statusCategory !== 'done') return false;
  const rec = after.recurrence as Partial<Recurrence> | null | undefined;
  if (!rec || typeof rec !== 'object' || !rec.seriesId) return false;
  if (rec.nextTaskId || rec.lastOne === true) return false;
  return after.dueAt instanceof Timestamp;
}

function uncheck(list: unknown): unknown[] {
  return Array.isArray(list)
    ? (list as unknown[]).map((c) => (c && typeof c === 'object' ? { ...c, done: false } : c))
    : [];
}

const subId = (nextId: string, oldId: string) =>
  `${nextId}_s${createHash('sha1').update(oldId).digest('hex').slice(0, 10)}`;

/**
 * Create the next task (and copies of the open subtasks) or mark the series
 * ended. Returns the new task id, or null.
 */
export async function spawnNextRepeat(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    after: DocData;
    project: DocData | null;
    actorId: string | null;
    nowMs?: number;
  },
): Promise<string | null> {
  const { projectId, taskId, after } = input;
  const rec = after.recurrence as Recurrence;
  const tasks = db.collection(COL.projects).doc(projectId).collection(COL.tasks);
  const oldRef = tasks.doc(taskId);
  const nowMs = input.nowMs ?? Date.now();
  const plan = planNextRepeat(
    rec,
    {
      dueAtMs: ms(after.dueAt) ?? nowMs,
      dueHasTime: after.dueHasTime === true,
      dueDate: (after.dueDate as string | null | undefined) ?? null,
      startAtMs: ms(after.startAt),
      startHasTime: after.startHasTime === true,
      startDate: (after.startDate as string | null | undefined) ?? null,
    },
    nowMs,
    nowMs,
  );
  const system = { actorId: null, actorKind: 'system' as const };
  if (plan.last) {
    const marked = await db.runTransaction(async (tx) => {
      const cur = await tx.get(oldRef);
      if (cur.get('recurrence.seriesId') !== rec.seriesId) return false; // Repeat removed since.
      tx.update(oldRef, { 'recurrence.lastOne': true });
      return true;
    });
    if (!marked) return null;
    await writeAuditEvents(db, projectId, taskId, `${input.eventId}_repeat`, system, [
      { type: 'recurrence_spawned', field: null, old: null, new: null, meta: { last: true } },
    ]);
    return null;
  }

  const nextId = recurrenceNextTaskId(rec);
  const key = typeof input.project?.key === 'string' ? input.project.key : '';
  const oldShortId = key
    ? shortTaskId(key, typeof after.number === 'number' ? after.number : null)
    : null;
  const columns = sortColumns(
    (Array.isArray(input.project?.columns) ? input.project.columns : []) as Parameters<
      typeof sortColumns
    >[0],
  );
  const open = columns.find((c) => c.category === 'open') ?? columns[0];
  if (!open) return null;
  const now = FieldValue.serverTimestamp();
  const actor = input.actorId ?? (typeof after.creatorId === 'string' ? after.creatorId : null);
  const base = (src: Record<string, unknown>): DocumentData => ({
    kind: 'task',
    title: src.title,
    description: src.description ?? '',
    columnId: open.id,
    statusCategory: open.category,
    order: src.order ?? 'a0',
    priority: src.priority ?? null,
    tagIds: Array.isArray(src.tagIds) ? src.tagIds : [],
    assigneeIds: Array.isArray(src.assigneeIds) ? src.assigneeIds : [],
    responsibleIds: Array.isArray(src.responsibleIds) ? src.responsibleIds : [],
    completion: {
      mode: (src.completion as { mode?: unknown } | undefined)?.mode === 'all' ? 'all' : 'any',
      doneBy: {},
    },
    creatorId: src.creatorId,
    // KD-94: the next one is approved by the same person.
    ...(typeof src.approver === 'string'
      ? { approver: src.approver, approverBy: src.approverBy ?? null }
      : {}),
    // KD-91
    ...(src.needsPhoto === true ? { needsPhoto: true } : {}),
    checklist: uncheck(src.checklist),
    ...(src.fields && typeof src.fields === 'object' ? { fields: src.fields } : {}),
    archived: false,
    deletedAt: null,
    serverOrigin: 'recurrence',
    createdAt: now,
    updatedAt: now,
    lastModifiedBy: actor ?? src.creatorId,
  });
  // KD-77: the next task and its subtasks have the same people above them.
  const inherited = (src: Record<string, unknown>) =>
    Array.isArray(src.inheritedIds) && src.inheritedIds.length
      ? { inheritedIds: src.inheritedIds as string[] }
      : {};
  const next: DocumentData = {
    ...base(after),
    startAt: plan.startAtMs === null ? null : Timestamp.fromMillis(plan.startAtMs),
    startHasTime: plan.startHasTime,
    startDate: plan.startDate,
    dueAt: Timestamp.fromMillis(plan.dueAtMs),
    dueHasTime: plan.dueHasTime,
    dueDate: plan.dueDate,
    parentId: after.parentId ?? null,
    ancestorIds: Array.isArray(after.ancestorIds) ? after.ancestorIds : [],
    ...inherited(after),
    recurrence: followingRecurrence(rec, taskId, oldShortId),
  };

  // Open subtasks (any depth) come along, unchecked (decisions-log 2026-12-05).
  const subs = await tasks.where('ancestorIds', 'array-contains', taskId).get();
  const open_ = subs.docs.filter(
    (d) =>
      d.get('deletedAt') == null &&
      d.get('archived') !== true &&
      d.get('statusCategory') !== 'done',
  );
  const idMap = new Map<string, string>([[taskId, nextId]]);
  for (const d of open_) idMap.set(d.id, subId(nextId, d.id));
  const subDocs: { id: string; doc: DocumentData }[] = [];
  for (const item of open_.map((d): { id: string; doc: DocumentData } | null => {
    const data = d.data() as Record<string, unknown>;
    const parent = typeof data.parentId === 'string' ? idMap.get(data.parentId) : undefined;
    if (!parent) return null;
    const anc = (Array.isArray(data.ancestorIds) ? (data.ancestorIds as string[]) : []).map(
      (a) => idMap.get(a) ?? a,
    );
    return {
      id: idMap.get(d.id) as string,
      doc: {
        ...base(data),
        startAt: null,
        startHasTime: false,
        startDate: null,
        dueAt: null,
        dueHasTime: false,
        dueDate: null,
        parentId: parent,
        ancestorIds: anc,
        ...inherited(data),
        recurrence: null,
      },
    };
  }))
    if (item) subDocs.push(item);

  // The next task gets its short number here, so History can name it ("Next one created:
  // {ID}, due {date}") without the next task being on the phone.
  const projectRef = db.collection(COL.projects).doc(projectId);
  const made = await db.runTransaction(async (tx) => {
    const [cur, existing, proj] = await Promise.all([
      tx.get(oldRef),
      tx.get(tasks.doc(nextId)),
      tx.get(projectRef),
    ]);
    const curRec = cur.get('recurrence') as Partial<Recurrence> | null | undefined;
    if (!cur.exists || !curRec) return null;
    // Made by an earlier run that may not have got further: the rest below is done again.
    if (existing.exists) {
      if (!curRec.nextTaskId) tx.update(oldRef, { 'recurrence.nextTaskId': nextId });
      return existing.data() as DocumentData;
    }
    if (curRec.nextTaskId) return null;
    const counter = proj.get('nextNumber') as unknown;
    const n =
      typeof counter === 'number' && Number.isInteger(counter) && counter >= 1 ? counter : 1;
    const doc = proj.exists ? { ...next, number: n } : next;
    tx.create(tasks.doc(nextId), doc);
    if (proj.exists) tx.update(projectRef, { nextNumber: n + 1 });
    for (const s of subDocs.slice(0, 400)) tx.set(tasks.doc(s.id), s.doc);
    tx.update(oldRef, { 'recurrence.nextTaskId': nextId });
    return doc;
  });
  if (!made) return nextId;
  // Named after the next task, not the event: completed twice in a row is still one entry.
  await writeAuditEvents(db, projectId, taskId, `repeat_${nextId}`, system, [
    {
      type: 'recurrence_spawned',
      field: null,
      old: null,
      new: nextId,
      meta: {
        nextTaskId: nextId,
        nextShortId: key && typeof made.number === 'number' ? shortTaskId(key, made.number) : null,
        dueAtMs: ms(made.dueAt) ?? plan.dueAtMs,
        dueHasTime: made.dueHasTime === true,
        dueDate: (made.dueDate as string | null | undefined) ?? null,
      },
    },
  ]);
  const followed = await followNextRepeat(
    db,
    { projectId, taskId },
    { projectId, taskId: nextId },
    input.eventId,
  );
  logger.info('repeat created', { projectId, taskId, nextId, subtasks: subDocs.length, followed });
  return nextId;
}
