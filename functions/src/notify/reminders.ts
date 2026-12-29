/**
 * Due-date reminders (sendDueReminders, every 15 minutes). Scans live,
 * not-done tasks due in a window around now, and for each person who should
 * be reminded (assignees whose part is not done, else the creator) checks
 * their lead time and zone. Delivery first (idempotent by a deterministic
 * key), then `remindedFor.{pid}` = the due instant, so a crash or retry never
 * sends twice and a changed due date re-arms the reminder.
 */
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  reminderDue,
  reminderKind,
  reminderRecipients,
  reminderScanWindow,
  resolvePrefs,
  shortTaskId,
  type ProjectForApprover,
} from '@karyavali/shared';
import { approvalOf, waitsForApproval } from '../approval/plan';
import { deliver, type PushSender } from './service';

type Prefs = ReturnType<typeof resolvePrefs>;

export interface ReminderRunResult {
  scanned: number;
  sent: number;
}

export async function runDueReminders(
  db: Firestore,
  nowMs: number,
  sender?: PushSender,
): Promise<ReminderRunResult> {
  const { fromMs, toMs } = reminderScanWindow(nowMs);
  const snap = await db
    .collectionGroup(COL.tasks)
    .where('archived', '==', false)
    .where('deletedAt', '==', null)
    .where('statusCategory', 'in', ['open', 'in_progress'])
    .where('dueAt', '>=', Timestamp.fromMillis(fromMs))
    .where('dueAt', '<=', Timestamp.fromMillis(toMs))
    .get();
  const prefsCache = new Map<string, Prefs>();
  const prefsOf = async (pid: string): Promise<Prefs> => {
    const hit = prefsCache.get(pid);
    if (hit) return hit;
    const s = await db.collection(COL.people).doc(pid).collection(COL.prefs).doc('main').get();
    const p = resolvePrefs(s.exists ? s.data() : null);
    prefsCache.set(pid, p);
    return p;
  };
  const projectCache = new Map<
    string,
    { name: string | null; key: string | null; approval: ProjectForApprover }
  >();
  const projectOf = async (projectId: string) => {
    const hit = projectCache.get(projectId);
    if (hit) return hit;
    const s = await db.collection(COL.projects).doc(projectId).get();
    const v = {
      name: typeof s.get('name') === 'string' ? (s.get('name') as string) : null,
      key: typeof s.get('key') === 'string' ? (s.get('key') as string) : null,
      approval: approvalOf(s.data()),
    };
    projectCache.set(projectId, v);
    return v;
  };

  let sent = 0;
  for (const doc of snap.docs) {
    const task = doc.data();
    if (task.kind === 'mirror') continue;
    const due = task.dueAt as unknown;
    if (!(due instanceof Timestamp)) continue;
    const dueAtMs = due.toMillis();
    const dueHasTime = task.dueHasTime === true;
    const remindedFor = (task.remindedFor ?? {}) as Record<string, unknown>;
    const projectId = doc.ref.parent.parent?.id ?? '';
    for (const pid of reminderRecipients(task)) {
      const prefs = await prefsOf(pid);
      const last = remindedFor[pid];
      const isDue = reminderDue({
        dueAtMs,
        dueHasTime,
        lead: prefs.reminderLead,
        timeZone: prefs.timeZone,
        nowMs,
        remindedForMs: typeof last === 'number' ? last : null,
      });
      if (!isDue) continue;
      const project = await projectOf(projectId);
      // KD-94: finished, it only waits for its approver.
      if (waitsForApproval(task, project.approval)) break;
      await deliver(
        db,
        [
          {
            type: 'due_reminder',
            recipientId: pid,
            actorId: null,
            projectId,
            taskId: doc.id,
            meta: {
              taskTitle: typeof task.title === 'string' ? task.title : null,
              shortId: project.key
                ? shortTaskId(project.key, typeof task.number === 'number' ? task.number : null)
                : null,
              projectName: project.name,
              reminderKind: reminderKind({ dueHasTime }, prefs.reminderLead),
              dueAtMs,
              dueHasTime,
            },
          },
        ],
        { eventKey: `reminder_${projectId}_${doc.id}_${dueAtMs}`, nowMs, sender },
      );
      await doc.ref.update({ [`remindedFor.${pid}`]: dueAtMs });
      sent++;
    }
  }
  return { scanned: snap.size, sent };
}
