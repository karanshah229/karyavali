/** KD-94 Approver: Firestore work when the approver of a whole project changes. */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  type CollectionReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
} from 'firebase-admin/firestore';
import {
  accountApproverOf,
  approverOf,
  COL,
  decidingApprover,
  isTaskComplete,
  paths,
  sortColumns,
  type InboxMeta,
  type ProjectForApprover,
} from '@karyavali/shared';
import type { NotifyEvent } from '../notify/plan';
import { writeTaskList } from '../notify/bulk';
import { deliver, safeId, throwIfUndelivered } from '../notify/service';
import { taskMeta } from '../notify/triggers';
import { projectInfo } from '../tasks/integrity';
import { bulkStamp } from '../tasks/service';
import {
  approvalOf,
  APPROVER_CARRIED,
  APPROVER_REMOVED,
  completionOf,
  handover,
  taskForApprover,
  waitingForOf,
} from './plan';

type Doc = Record<string, unknown>;

/** Project fields that decide who approves. */
export const APPROVER_FIELDS = [
  'approver',
  'ownerApprover',
  'cannotApprove',
  'memberIds',
  'ownerId',
] as const;

/**
 * Who approves changed for a project: another person was chosen, or the one named joined, left or
 * got another role. Waiting tasks go to whoever approves now, in one Inbox row; without an approver
 * they become done (the app asked first), and `waitingFor` follows. Safe to repeat: rows are named
 * after the event, and a task that is done, or whose choice says otherwise, is left alone.
 */
export async function settleApprover(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    before: Doc;
    after: Doc;
    /** As it is now. What changed again since is left to that change's own event. */
    project: Doc;
    /** Who chose it; null when it follows from someone joining, leaving or a new role. */
    actorId: string | null;
    /** It follows from the Owner's account: `onAccountApprover` tells once for all projects. */
    fromAccount?: boolean;
  },
): Promise<void> {
  const { eventId, projectId, project, actorId } = input;
  const was = approvalOf(input.before);
  const now = approvalOf(input.after);
  const current = approvalOf(project);
  const tasks = db.collection(`${paths.project(projectId)}/${COL.tasks}`);
  const everywhere = approverOf(null, was) ?? approverOf(null, now);
  const open = await mayWait(tasks, !!everywhere).get();
  const waiting = new Map<string, DocumentSnapshot[]>();
  const finished: DocumentSnapshot[] = [];
  for (const d of open.docs) {
    if (d.get('deletedAt') != null || d.get('archived') === true) continue;
    if (d.get('statusCategory') === 'done') continue;
    const t = taskForApprover(d.data());
    if (decidingApprover(t, now) !== decidingApprover(t, current)) continue;
    const next = handover(d.data(), was, now);
    if (next === 'complete') finished.push(d);
    else if (next) waiting.set(next.to, [...(waiting.get(next.to) ?? []), d]);
  }
  const completed = await complete(db, { projectId, project, actorId, eventId }, finished);
  // What was completed just now is settled by its own write.
  const done = new Set(completed ? finished.map((d) => d.id) : []);
  await storeWaitingFor(
    db,
    open.docs.filter((d) => !done.has(d.id)),
    current,
  );

  const decides = decidingApprover(null, now);
  if (
    !input.fromAccount &&
    decides &&
    decides !== decidingApprover(null, was) &&
    decides === decidingApprover(null, current) &&
    !waiting.has(decides) &&
    !(await accountChanged(db, now))
  )
    waiting.set(decides, []);
  const eventKey = `${eventId}_approver`;
  const named = approverOf(null, now)?.personId ?? null;
  const events: NotifyEvent[] = [];
  for (const [recipientId, tasks] of waiting) {
    if (recipientId === actorId) continue;
    const meta: InboxMeta = {
      projectName: typeof project.name === 'string' ? project.name : null,
      taskCount: tasks.length,
      ...(tasks.length > 0 ? { taskList: true } : {}),
      ...(named && named !== decides && recipientId === decides ? { personId: named } : {}),
    };
    const event = { actorId: null, projectId, taskId: null, recipientId, meta };
    if (tasks.length > 0)
      await writeTaskList(
        db,
        recipientId,
        safeId(eventKey),
        tasks.map((d) => ({
          ...event,
          type: 'approver_changed' as const,
          taskId: d.id,
          meta: taskMeta(d.data() ?? {}, project),
        })),
      );
    events.push({ ...event, type: 'approver_changed' });
  }
  if (events.length) throwIfUndelivered(await deliver(db, events, { eventKey }));
  if (finished.length || events.length)
    logger.info('approver changed', { projectId, done: finished.length, told: events.length });
}

/**
 * Does the Owner's account name someone else by now than this project did? Then that change tells,
 * once for all projects. Someone who deletes their account leaves the projects while it is copied.
 */
async function accountChanged(db: Firestore, project: ProjectForApprover): Promise<boolean> {
  if (!project.ownerId || approverOf(null, project)?.level !== 'account') return false;
  const prefs = await db.doc(paths.prefs(project.ownerId)).get();
  return accountApproverOf(prefs.data()) !== project.ownerApprover;
}

/**
 * Keeps `Task.waitingFor` right on these tasks. onTaskWrite does it when a task changes; this is for
 * when who approves changes instead. A task that changes meanwhile is put right by its own event.
 */
export async function storeWaitingFor(
  db: Firestore,
  tasks: readonly DocumentSnapshot[],
  project: ProjectForApprover,
): Promise<number> {
  const wrong = tasks.flatMap((d) => {
    const want = waitingForOf(d.data() ?? {}, project);
    return want === (d.get('waitingFor') ?? null) ? [] : [{ ref: d.ref, want }];
  });
  for (let i = 0; i < wrong.length; i += 400) {
    const batch = db.batch();
    for (const { ref, want } of wrong.slice(i, i + 400))
      batch.update(ref, { waitingFor: want ?? FieldValue.delete() });
    await batch.commit();
  }
  return wrong.length;
}

/** Tasks that can wait: without an approver for the whole project only those that name one. */
export const mayWait = (tasks: CollectionReference, everywhere: boolean): Query =>
  everywhere
    ? tasks.where('statusCategory', 'in', ['open', 'in_progress'])
    : tasks.where('approver', '>', '');

/** `storeWaitingFor` for a whole project, as it is now. */
export async function settleWaitingFor(db: Firestore, projectId: string): Promise<void> {
  const ref = db.doc(paths.project(projectId));
  const approval = approvalOf((await ref.get()).data());
  const { docs } = await mayWait(ref.collection(COL.tasks), !!approverOf(null, approval)).get();
  await storeWaitingFor(db, docs, approval);
}

async function complete(
  db: Firestore,
  info: { projectId: string; project: Doc; actorId: string | null; eventId: string },
  tasks: readonly DocumentSnapshot[],
): Promise<boolean> {
  const done = sortColumns(projectInfo(info.project).columns).find((c) => c.category === 'done');
  if (!done) return false;
  const serverWrite = bulkStamp(APPROVER_REMOVED, info.eventId);
  for (const d of tasks)
    await db.runTransaction(async (tx) => {
      const [task, project] = await tx.getAll(d.ref, db.doc(paths.project(info.projectId)));
      const data = task?.data();
      // Sent back, or an approver again, since.
      if (!data || data.statusCategory === 'done' || data.deletedAt != null) return;
      if (!isTaskComplete(completionOf(data), (data.assigneeIds ?? []) as string[])) return;
      if (approverOf(taskForApprover(data), approvalOf(project?.data()))) return;
      tx.update(d.ref, {
        columnId: done.id,
        statusCategory: done.category,
        serverNote: { code: 'completed_by_all', at: FieldValue.serverTimestamp() },
        serverWrite,
        updatedAt: FieldValue.serverTimestamp(),
        ...(info.actorId ? { lastModifiedBy: info.actorId } : {}),
      });
    });
  return true;
}

/** Someone else takes a person's place as approver of single tasks (new number, deleted account). */
export async function replaceTaskApprover(
  db: Firestore,
  projectId: string,
  from: string,
  to: string,
): Promise<number> {
  const snap = await db
    .collection(`${paths.project(projectId)}/${COL.tasks}`)
    .where('approver', '==', from)
    .get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    for (const d of snap.docs.slice(i, i + 400))
      batch.update(d.ref, {
        approver: to,
        serverWrite: bulkStamp(APPROVER_CARRIED, `${from}_${to}_${d.id}`),
      });
    await batch.commit();
  }
  return snap.size;
}
