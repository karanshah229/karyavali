import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  BULK_ID_MAX,
  BULK_JOB_ACTIONS,
  type BulkJobAction,
  type StartBulkJobRequest,
  type StartBulkJobResult,
} from '@karyavali/shared';
import { db } from '../lib/admin';
import { runJob, startJob } from '../jobs/service';
import { MoveError } from '../tasks/move';
import { requirePid } from './people';

function idArg(v: unknown, name: string, max = 200): string {
  if (typeof v !== 'string' || !v || v.length > max || v.includes('/'))
    throw new HttpsError('invalid-argument', `${name} is required`);
  return v;
}

/**
 * KD-62 Move the selected tasks: starts a job the server finishes by itself. Request:
 * StartBulkJobRequest; result: StartBulkJobResult. Errors as for `moveTask`, for what is wrong with
 * the projects; what is wrong with one task is in the job's result.
 */
export const startBulkJob = onCall(
  { timeoutSeconds: 300, memory: '512MiB' },
  async (request): Promise<StartBulkJobResult> => {
    const pid = requirePid(request);
    const data = (request.data ?? {}) as Partial<Record<keyof StartBulkJobRequest, unknown>>;
    if (!BULK_JOB_ACTIONS.includes(data.action as BulkJobAction))
      throw new HttpsError('invalid-argument', 'action is required');
    if (!Array.isArray(data.taskIds) || data.taskIds.length === 0)
      throw new HttpsError('invalid-argument', 'taskIds is required');
    try {
      return await startJob(db(), pid, {
        jobId: idArg(data.jobId, 'jobId', BULK_ID_MAX),
        action: data.action as BulkJobAction,
        projectId: idArg(data.projectId, 'projectId'),
        toProjectId: idArg(data.toProjectId, 'toProjectId'),
        taskIds: data.taskIds.map((id) => idArg(id, 'taskIds')),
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

/** One run of a job: some minutes of its tasks, then the next run (see ../jobs/service). */
export const onBulkJobRun = onDocumentCreated(
  {
    document: 'people/{personId}/bulkJobs/{jobId}/runs/{run}',
    retry: true,
    timeoutSeconds: 540,
    memory: '1GiB',
  },
  async (event) => {
    const { personId, jobId, run } = event.params;
    const result = await runJob(db(), { personId, jobId, run: Number(run) });
    logger.debug('job run', { personId, jobId, run, result });
  },
);
