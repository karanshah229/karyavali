/** KD-94 Approver: Firestore work when the approver of a whole project changes. */
import { logger } from 'firebase-functions';
import { FieldValue, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import {
  approverOf,
  COL,
  decidingApprover,
  isTaskComplete,
  paths,
  sortColumns,
  type InboxMeta,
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
 * they become done (the app asked first). Safe to repeat: rows are named after the event, and a
 * task that is done, or whose choice says otherwise, is left alone.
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
  // Without an approver for the whole project, only tasks that name one themselves can wait.
  const everywhere = approverOf(null, was) ?? approverOf(null, now);
  const open = await (
    everywhere
      ? tasks.where('statusCategory', 'in', ['open', 'in_progress'])
      : tasks.where('approver', '>', '')
  ).get();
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
  await complete(db, { projectId, project, actorId, eventId }, finished);

  const decides = decidingApprover(null, now);
  if (
    !input.fromAccount &&
    decides &&
    decides !== decidingApprover(null, was) &&
    decides === decidingApprover(null, current) &&
    !waiting.has(decides)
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

async function complete(
  db: Firestore,
  info: { projectId: string; project: Doc; actorId: string | null; eventId: string },
  tasks: readonly DocumentSnapshot[],
): Promise<void> {
  const done = sortColumns(projectInfo(info.project).columns).find((c) => c.category === 'done');
  if (!done) return;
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
