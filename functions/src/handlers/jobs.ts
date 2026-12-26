import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  BULK_ID_MAX,
  BULK_JOB_ACTIONS,
  type BulkCopyOptions,
  type StartBulkJobRequest,
  type StartBulkJobResult,
  type TaskSource,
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

const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {};

function listArg<T>(v: unknown, name: string, item: (v: unknown) => T): T[] {
  if (!Array.isArray(v) || v.length === 0)
    throw new HttpsError('invalid-argument', `${name} is required`);
  return v.map(item);
}

const sourceArg = (v: unknown): TaskSource => ({
  projectId: idArg(record(v).projectId, 'tasks'),
  taskId: idArg(record(v).taskId, 'tasks'),
});

function copyArg(v: unknown): BulkCopyOptions {
  const { subtasks, checklist, assignees } = record(v);
  if (
    typeof subtasks !== 'boolean' ||
    typeof checklist !== 'boolean' ||
    typeof assignees !== 'boolean'
  )
    throw new HttpsError('invalid-argument', 'copy is required');
  return { subtasks, checklist, assignees };
}

function requestArg(value: unknown): StartBulkJobRequest {
  const data = record(value);
  const action = BULK_JOB_ACTIONS.find((a) => a === data.action);
  if (!action) throw new HttpsError('invalid-argument', 'action is required');
  const base = {
    jobId: idArg(data.jobId, 'jobId', BULK_ID_MAX),
    toProjectId: idArg(data.toProjectId, 'toProjectId'),
  };
  if (action === 'move')
    return {
      ...base,
      action,
      projectId: idArg(data.projectId, 'projectId'),
      taskIds: listArg(data.taskIds, 'taskIds', (id) => idArg(id, 'taskIds')),
    };
  const tasks = listArg(data.tasks, 'tasks', sourceArg);
  return action === 'copy'
    ? { ...base, action, tasks, copy: copyArg(data.copy) }
    : { ...base, action, tasks };
}

/**
 * KD-62, KD-63 Move, copy or show the selected tasks: starts a job the server finishes by itself.
 * Request: StartBulkJobRequest; result: StartBulkJobResult. Errors as for `moveTask`, for what is wrong with
 * the projects; what is wrong with one task is in the job's result.
 */
export const startBulkJob = onCall(
  { timeoutSeconds: 300, memory: '512MiB' },
  async (request): Promise<StartBulkJobResult> => {
    const pid = requirePid(request);
    const job = requestArg(request.data);
    try {
      return await startJob(db(), pid, job);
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
