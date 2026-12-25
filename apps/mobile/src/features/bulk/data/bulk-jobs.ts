/**
 * Actions the server does as a job (KD-62): starting one, and reading how far it is. The app only
 * starts it and watches: closing the app, or losing the connection, stops nothing.
 */
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  BULK_JOB_STALE_MS,
  COL,
  paths,
  type BulkJob,
  type BulkJobFailure,
  type StartBulkJobRequest,
  type TimestampLike,
} from '@karyavali/shared';

import { callableErrorCode, isNetworkError } from '@/data/member-ops';
import { newId } from '@/data/mutations';
import { useLiveQuery } from '@/data/subscribe';
import { db } from '@/lib/firebase';
import { callStartBulkJob } from '@/lib/firebase/callables';
import { useAuthStore } from '@/stores/auth';

export type JobDoc = Pick<
  BulkJob,
  'action' | 'projectId' | 'toProjectName' | 'total' | 'done' | 'failed' | 'state'
> & { id: string; updatedMs: number };

/** What this phone knows of the jobs it started: "Try again" selects tasks on the screen they were on. */
const startedHere = new Map<string, { onTryAgain?(keys: string[]): void }>();
export const startedJob = (id: string) => startedHere.get(id);
export const forgetJob = (id: string) => void startedHere.delete(id);

export const jobToastId = (id: string) => `job-${id}`;

export type StartOutcome = { ok: true } | { ok: false; code: string; network: boolean };

type WithoutId<T> = T extends unknown ? Omit<T, 'jobId'> : never;
export type JobRequest = WithoutId<StartBulkJobRequest>;

/** Starts a job; never throws. `onId` gets the job's id before the call. */
export async function startJob(
  request: JobRequest,
  onTryAgain: ((keys: string[]) => void) | undefined,
  onId: (id: string) => void,
): Promise<StartOutcome> {
  const jobId = newId(COL.projects);
  startedHere.set(jobId, { onTryAgain });
  onId(jobId);
  const start = () => callStartBulkJob({ jobId, ...request });
  try {
    await start().catch((error: unknown) => {
      // The answer may be all that was lost. The same id again starts nothing twice.
      if (isNetworkError(error)) return start();
      throw error;
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, code: callableErrorCode(error), network: isNetworkError(error) };
  }
}

export function toJobDoc(id: string, d: DocumentData): JobDoc {
  const j = d as Partial<BulkJob<TimestampLike>>;
  return {
    id,
    action: j.action ?? 'move',
    projectId: j.projectId ?? '',
    toProjectName: j.toProjectName ?? '',
    total: j.total ?? 0,
    done: j.done ?? 0,
    failed: j.failed ?? 0,
    state: j.state ?? 'done',
    updatedMs: j.updatedAt?.toMillis?.() ?? Date.now(),
  };
}

/** Still at work, as far as this phone knows. */
export const isRunning = (job: JobDoc, nowMs: number) =>
  job.state === 'running' && nowMs - job.updatedMs < BULK_JOB_STALE_MS;

const jobsOf = (pid: string) => `${paths.person(pid)}/${COL.bulkJobs}`;

/** My newest jobs. */
export function useBulkJobs() {
  const pid = useAuthStore((s) => s.pid);
  return useLiveQuery(
    pid ? `bulk-jobs:${pid}` : null,
    () => query(collection(db(), jobsOf(pid as string)), orderBy('createdAt', 'desc'), limit(5)),
    (d) => toJobDoc(d.id, d.data()),
  );
}

/** The tasks a job could not do, in their order. Empty when they can't be read now. */
export async function readFailures(jobId: string): Promise<BulkJobFailure[]> {
  const pid = useAuthStore.getState().pid;
  if (!pid) return [];
  try {
    const snap = await getDocs(
      query(
        collection(db(), `${jobsOf(pid)}/${jobId}/${COL.bulkJobFailures}`),
        orderBy('index', 'asc'),
      ),
    );
    return snap.docs.map((d) => d.data() as BulkJobFailure);
  } catch {
    return [];
  }
}
