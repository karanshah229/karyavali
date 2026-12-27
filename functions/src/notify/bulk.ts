/**
 * KD-48 bulk changes: one Inbox row and at most one push per person for a change of many tasks.
 *
 * onTaskWrite stores what one task's write would have sent as a part of the bulk change
 * (`people/{actor}/bulkChanges/{bulkId}/parts/{projectId}~{taskId}`), also when it is nothing, so the parts
 * can be counted. When as many parts as expected are in, `sendBulkChange` sends them grouped by
 * person; `sweepBulkChanges` (the 15-minute schedule) sends what has arrived when nothing new came
 * in for BULK_IDLE_MS, and deletes records after BULK_KEEP_MS.
 *
 * Nothing is lost or sent twice: sending takes a short lease in a transaction, rows have ids made
 * of the change and its round (`deliver` ignores one it already wrote), and a round counts as sent
 * only after delivery, so a crash half way is picked up by the schedule.
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  BULK_ID_MAX,
  BULK_IDLE_MS,
  BULK_KEEP_MS,
  BULK_LIST_PAGE,
  COL,
  paths,
  type BulkListPage,
  type BulkListTask,
  type InboxMeta,
  type InboxType,
} from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { strongestPerRecipient, type NotifyEvent } from './plan';
import { deliver, safeId, throwIfUndelivered, type PushSender } from './service';

/** How long one sender has before another may take over. */
const LEASE_MS = 2 * 60_000;
const SWEEP_LIMIT = 200;

const partsOf = (ref: DocumentReference) => ref.collection(COL.bulkParts);

/**
 * The bulk change this write belongs to: `bulkId` changed in it, a person made it, and the record
 * is theirs (looked up under the writer, so naming someone else's change does nothing).
 */
export async function bulkChangeOf(
  db: Firestore,
  before: DocData | null,
  after: DocData | null,
  actorId: string | null,
): Promise<DocumentReference | null> {
  const id = after?.bulkId;
  if (!before || !actorId || typeof id !== 'string' || !id || id === before.bulkId) return null;
  if (id.length > BULK_ID_MAX || id.includes('/')) return null;
  const ref = db.doc(paths.bulkChange(actorId, id));
  return (await ref.get()).exists ? ref : null;
}

/** Store one task's notifications, then send the change if it was the last task. */
export async function storeBulkPart(
  db: Firestore,
  ref: DocumentReference,
  input: {
    projectId: string;
    taskId: string;
    events: readonly NotifyEvent[];
    sender?: PushSender;
  },
): Promise<void> {
  // A Linked task has the same id in every project that shows it, so the key has both ids.
  const part = partsOf(ref).doc(`${input.projectId}~${input.taskId}`);
  try {
    await part.create({
      projectId: input.projectId,
      taskId: input.taskId,
      // One event per person and task, as when it is sent at once.
      events: strongestPerRecipient(input.events),
      at: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    // The same event delivered again: its part is there; still try to send.
    if ((err as { code?: unknown }).code !== 6) throw err;
  }
  await sendBulkChange(db, ref, input.sender ? { sender: input.sender } : {});
}

export type BulkSendResult = 'sent' | 'waiting' | 'busy' | 'gone';

export async function sendBulkChange(
  db: Firestore,
  ref: DocumentReference,
  opts: { idle?: boolean; nowMs?: number; sender?: PushSender } = {},
): Promise<BulkSendResult> {
  const nowMs = opts.nowMs ?? Date.now();
  const [record, count] = await Promise.all([ref.get(), partsOf(ref).count().get()]);
  if (!record.exists) return 'gone';
  if (!opts.idle && count.data().count < Number(record.get('expected') ?? 0)) return 'waiting';

  const claim = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    if (Number(snap.get('leaseUntilMs') ?? 0) > nowMs) return null;
    tx.update(ref, { leaseUntilMs: nowMs + LEASE_MS });
    return {
      round: Number(snap.get('round') ?? 0),
      sentThrough: (snap.get('sentThrough') as Timestamp | undefined) ?? null,
    };
  });
  if (!claim) return 'busy';

  let query = partsOf(ref).orderBy('at');
  if (claim.sentThrough) query = query.startAfter(claim.sentThrough);
  const parts = (await query.get()).docs;
  const actorId = ref.parent.parent?.id ?? '';
  const events = parts.flatMap((d) => (d.get('events') as NotifyEvent[] | undefined) ?? []);
  if (events.length > 0)
    try {
      await deliverGrouped(db, events, {
        eventKey: `bulk_${actorId}_${ref.id}_${claim.round}`,
        nowMs,
        ...(opts.sender ? { sender: opts.sender } : {}),
      });
    } catch (err) {
      // Same round next time, so who has their row gets no second one.
      await ref.update({ leaseUntilMs: 0 });
      throw err;
    }

  // Done when every expected part is sent. `expected` is read again: the app may have lowered it.
  const total = (await partsOf(ref).count().get()).data().count;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const newest = parts.at(-1)?.get('at') as Timestamp | undefined;
    const sentCount = Number(snap.get('sentCount') ?? 0) + parts.length;
    const all = sentCount >= total && total >= Number(snap.get('expected') ?? 0);
    tx.update(ref, {
      leaseUntilMs: 0,
      sentCount,
      round: claim.round + (parts.length > 0 ? 1 : 0),
      ...(newest ? { sentThrough: newest } : {}),
      state: all ? 'sent' : 'open',
    });
  });
  return 'sent';
}

/** One value shared by all, else null. */
function common<T>(values: readonly (T | null | undefined)[]): T | null {
  const [first] = values;
  return first != null && values.every((v) => v === first) ? first : null;
}

/** KD-94: something waits for this person's approval. */
const APPROVAL: InboxType[] = ['approval_asked', 'approver_changed'];

/** The "many tasks" type for these events, and whether they are of two kinds. */
function groupedType(list: readonly NotifyEvent[]): { type: InboxType; mixed?: true } {
  const all = (...types: InboxType[]) => list.every((e) => types.includes(e.type));
  if (all('assigned')) return { type: 'assigned_tasks' };
  if (all('unassigned')) return { type: 'unassigned_tasks' };
  if (all('unassigned_self')) return { type: 'unassigned_self_tasks' };
  if (all('unassigned', 'unassigned_self')) return { type: 'unassigned_tasks', mixed: true };
  if (all('moved_project')) return { type: 'moved_tasks' };
  if (all('approver_changed')) return { type: 'approver_changed' };
  if (all(...APPROVAL)) return { type: 'approval_asked_tasks' };
  return { type: all('completed') ? 'completed_tasks' : 'status_moved_tasks' };
}

/** The row for one person's tasks: today's ordinary one for a single task. */
export function groupedEvent(list: readonly NotifyEvent[]): NotifyEvent {
  const first = list[0] as NotifyEvent;
  if (list.length === 1) return first;
  const { type, mixed } = groupedType(list);
  const meta: InboxMeta = {
    taskCount: list.length,
    projectName: common(list.map((e) => e.meta.projectName)),
    statusName: common(list.map((e) => e.meta.statusName)),
    // One of them by name: "They can now see {task}" when a person not on Karyavali yet joins.
    ...(type === 'assigned_tasks' ? { taskTitle: first.meta.taskTitle ?? null } : {}),
    ...(mixed ? { mixed } : {}),
    ...(type === 'approver_changed' ? { taskList: true } : {}),
    ...(list.every((e) => e.meta.approved) ? { approved: true } : {}),
    ...(type === 'moved_tasks'
      ? { toProjectName: common(list.map((e) => e.meta.toProjectName)) }
      : {}),
  };
  return {
    type,
    recipientId: first.recipientId,
    actorId: first.actorId,
    projectId: common(list.map((e) => e.projectId)),
    taskId: null,
    meta,
  };
}

/** One row (and at most one push) per person for all of these; the tasks are listed under it. */
export async function deliverGrouped(
  db: Firestore,
  events: readonly NotifyEvent[],
  opts: { eventKey: string; nowMs: number; sender?: PushSender },
): Promise<void> {
  // KD-94: what someone has to approve is a row of its own, not one of "changed 8 tasks".
  const asks = events.filter((e) => APPROVAL.includes(e.type));
  if (asks.length > 0 && asks.length < events.length) {
    await deliverGrouped(db, asks, { ...opts, eventKey: `${opts.eventKey}_approval` });
    events = events.filter((e) => !APPROVAL.includes(e.type));
  }
  const byPerson = new Map<string, NotifyEvent[]>();
  for (const e of events) byPerson.set(e.recipientId, [...(byPerson.get(e.recipientId) ?? []), e]);
  for (const [personId, list] of byPerson) {
    // The list first, so the row never opens an empty one.
    if (list.length > 1 && (await db.doc(paths.person(personId)).get()).exists)
      await writeTaskList(db, personId, safeId(opts.eventKey), list);
  }
  throwIfUndelivered(await deliver(db, [...byPerson.values()].map(groupedEvent), opts));
}

/** The tasks behind a row, in pages (one document holds at most 1 MiB). */
export async function writeTaskList(
  db: Firestore,
  personId: string,
  itemId: string,
  list: readonly NotifyEvent[],
): Promise<void> {
  const tasks: BulkListTask[] = list.map((e) => ({
    projectId: e.projectId ?? '',
    taskId: e.taskId ?? '',
    title: e.meta.taskTitle ?? '',
    shortId: e.meta.shortId ?? null,
    // A moved task is listed where it is now.
    projectName: e.meta.toProjectName ?? e.meta.projectName ?? null,
  }));
  await writeListPages(db, personId, itemId, tasks);
}

export async function writeListPages(
  db: Firestore,
  personId: string,
  itemId: string,
  tasks: readonly BulkListTask[],
): Promise<void> {
  const pages = db.collection(paths.inboxTaskPages(personId, itemId));
  for (let index = 0; index * BULK_LIST_PAGE < tasks.length; index++)
    await pages.doc(String(index).padStart(5, '0')).set({
      index,
      tasks: tasks.slice(index * BULK_LIST_PAGE, (index + 1) * BULK_LIST_PAGE),
    } satisfies BulkListPage);
}

/** The 15-minute schedule: send changes that stopped arriving, delete old records. */
export async function sweepBulkChanges(
  db: Firestore,
  nowMs: number,
  sender?: PushSender,
): Promise<{ sent: number; deleted: number }> {
  let sent = 0;
  let deleted = 0;
  const group = db.collectionGroup(COL.bulkChanges);
  const open = await group.where('state', '==', 'open').limit(SWEEP_LIMIT).get();
  for (const doc of open.docs) {
    try {
      const last = (await partsOf(doc.ref).orderBy('at', 'desc').limit(1).get()).docs[0];
      const newest = last?.get('at') as Timestamp | undefined;
      if (!newest || newest.toMillis() > nowMs - BULK_IDLE_MS) continue;
      const sentThrough = doc.get('sentThrough') as Timestamp | undefined;
      const allSent = !!sentThrough && sentThrough.toMillis() >= newest.toMillis();
      const done = (await partsOf(doc.ref).count().get()).data().count >= doc.get('expected');
      if (allSent && !done) continue; // Still waiting for the rest; nothing new to send.
      const r = await sendBulkChange(db, doc.ref, {
        idle: true,
        nowMs,
        ...(sender ? { sender } : {}),
      });
      if (r === 'sent') sent++;
    } catch (err) {
      logger.error('bulk change not sent', { id: doc.id, error: String(err) });
    }
  }
  const old = await group
    .where('createdAt', '<', Timestamp.fromMillis(nowMs - BULK_KEEP_MS))
    .limit(SWEEP_LIMIT)
    .get();
  for (const doc of old.docs) {
    await db.recursiveDelete(doc.ref);
    deleted++;
  }
  return { sent, deleted };
}
