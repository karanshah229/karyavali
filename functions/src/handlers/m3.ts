import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { COL, paths, type MoveTaskRequest, type MoveTaskResult } from '@karyavali/shared';
import { REGION } from '../config';
import { db } from '../lib/admin';
import { resolveActor } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { MoveError, moveTaskToProject } from '../tasks/move';
import { retried, Steps } from '../lib/events';
import { diffTimeLog, syncTimeTotals } from '../time/service';
import { runDigest, syncDigestNextAt } from '../notify/digest';
import { makeDueRepeats } from '../tasks/recurrence';
import { onAccountApprover } from '../approval/account';
import { copiedByMove } from './tasks';
import { projectGoingById } from '../account/service';
import { requirePid } from './people';

function idArg(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v || v.length > 200 || v.includes('/'))
    throw new HttpsError('invalid-argument', `${name} is required`);
  return v;
}

/**
 * Move to project (12A.7, E50). Request: MoveTaskRequest; result:
 * MoveTaskResult. Errors: `failed-precondition` with `details.code` in
 * MOVE_ERROR_CODES (`not-found` for not_found).
 */
export const moveTask = onCall(
  { timeoutSeconds: 300, memory: '512MiB' },
  async (request): Promise<MoveTaskResult> => {
    const pid = requirePid(request);
    const data = (request.data ?? {}) as Partial<Record<keyof MoveTaskRequest, unknown>>;
    try {
      return await moveTaskToProject(db(), {
        callerId: pid,
        projectId: idArg(data.projectId, 'projectId'),
        taskId: idArg(data.taskId, 'taskId'),
        toProjectId: idArg(data.toProjectId, 'toProjectId'),
      });
    } catch (err) {
      if (err instanceof MoveError)
        throw new HttpsError(
          err.code === 'not_found' ? 'not-found' : 'failed-precondition',
          err.message,
          { code: err.code },
        );
      throw err;
    }
  },
);

/**
 * Time entries (12A.13, E52): History ("logged 1h 30m", "changed a time
 * entry", "deleted a time entry") and the task's totals. Never notified.
 */
export const onTimeLogWrite = onDocumentWritten(
  { document: 'projects/{projectId}/tasks/{taskId}/timeLogs/{logId}', retry: true },
  retried('onTimeLogWrite', async (event) => {
    const { projectId, taskId, logId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const taskRef = firestore.doc(`${COL.projects}/${projectId}/${COL.tasks}/${taskId}`);
    // KD-36: a project that is gone or being deleted, or a task that is gone: nothing to record.
    if (await projectGoingById(firestore, projectId)) return;
    const task = await taskRef.get();
    if (!task.exists) return;
    const steps = new Steps({ projectId, taskId, logId, eventId: event.id });
    await steps.run('history', async () => {
      if (!before && !!after && copiedByMove(task, after.createdAt)) return;
      await writeAuditEvents(
        firestore,
        projectId,
        taskId,
        event.id,
        resolveActor(before, after, 'personId'),
        diffTimeLog(logId, before, after),
      );
    });
    await steps.run('totals', () => syncTimeTotals(firestore, projectId, taskId));
    steps.finish();
  }),
);

/**
 * P7 Daily summary (E54): keep people/{pid}.digestNextAt in step with prefs and zone. KD-94: copy
 * the approver of everything the person owns to their projects.
 */
export const onPrefsWrite = onDocumentWritten(
  { document: `${COL.people}/{personId}/${COL.prefs}/{docId}`, retry: true },
  retried('onPrefsWrite', async (event) => {
    const { personId, docId } = event.params;
    if (docId !== 'main') return;
    const steps = new Steps({ personId, eventId: event.id });
    await steps.run('daily summary', async () => {
      // As it is now: the event may come late or twice.
      const prefs = await db().doc(paths.prefs(personId)).get();
      await syncDigestNextAt(db(), personId, prefs.data() ?? null);
    });
    await steps.run('approver', () =>
      onAccountApprover(db(), {
        eventId: event.id,
        personId,
        before: event.data?.before.data() ?? null,
        after: event.data?.after.data() ?? null,
      }),
    );
    steps.finish();
  }),
);

/**
 * Every 15 minutes (UTC): the daily summary of people whose local summary time has come, and
 * (KD-86) the next task of repeats whose day has come. One doesn't stop the other.
 */
export const sendDigest = onSchedule(
  {
    schedule: 'every 15 minutes',
    region: REGION,
    timeZone: 'UTC',
    retryCount: 0,
    timeoutSeconds: 300,
  },
  async () => {
    const steps = new Steps({ job: 'sendDigest' });
    await steps.run('daily summaries', async () => {
      const r = await runDigest(db(), Date.now());
      if (r.due) logger.info('daily summaries', r);
    });
    await steps.run('repeats', async () => {
      const r = await makeDueRepeats(db(), Date.now());
      if (r.due) logger.info('repeats', r);
    });
    steps.finish();
  },
);
