import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { COL, type MoveTaskRequest, type MoveTaskResult } from '@karyavali/shared';
import { REGION } from '../config';
import { db } from '../lib/admin';
import { resolveActor } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { MoveError, moveTaskToProject } from '../tasks/move';
import { diffTimeLog, syncTimeTotals } from '../time/service';
import { runDigest, syncDigestNextAt } from '../notify/digest';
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
  'projects/{projectId}/tasks/{taskId}/timeLogs/{logId}',
  async (event) => {
    const { projectId, taskId, logId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const taskRef = firestore.doc(`${COL.projects}/${projectId}/${COL.tasks}/${taskId}`);
    // KD-36: removed with a project an account deletion is deleting: nothing to record.
    if (before && !after && (await projectGoingById(firestore, projectId))) return;
    const copied = !before && !!after && (await copiedByMove(taskRef, after.createdAt));
    if (!copied)
      await writeAuditEvents(
        firestore,
        projectId,
        taskId,
        event.id,
        resolveActor(before, after, 'personId'),
        diffTimeLog(logId, before, after),
      );
    await syncTimeTotals(firestore, projectId, taskId);
  },
);

/** P7 Daily summary (E54): keep people/{pid}.digestNextAt in step with prefs and zone. */
export const onPrefsWrite = onDocumentWritten(
  `${COL.people}/{personId}/${COL.prefs}/{docId}`,
  async (event) => {
    if (event.params.docId !== 'main') return;
    const after = event.data?.after.data() ?? null;
    await syncDigestNextAt(db(), event.params.personId, after);
  },
);

/** Daily summary, every 15 minutes for people whose local summary time has come (UTC). */
export const sendDigest = onSchedule(
  { schedule: 'every 15 minutes', region: REGION, timeZone: 'UTC', retryCount: 0 },
  async () => {
    const r = await runDigest(db(), Date.now());
    if (r.due) logger.info('daily summaries', r);
  },
);
