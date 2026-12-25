/**
 * Bulk actions the server does as a job (KD-48 RFC, "Large selections"): Move to another project
 * (KD-62). Make a copy and Show in another project (KD-63) use the same runner.
 *
 * - The app calls `startBulkJob` with an id it made, so calling again after a lost answer starts
 *   nothing twice. It needs a connection.
 * - The server works through the tasks one after the other and writes `people/{pid}/bulkJobs/{jobId}`
 *   after each: the app reads it for "Moving 40 of 250 tasks", also after it was closed.
 * - Rights are checked for each task when its turn comes. One that can't be done stays as it was and
 *   is listed in `failures`.
 * - At the end each person gets one Inbox row, and the one who started it a row with the result.
 */
import type { MoveErrorCode } from './move';
import type { ProjectId, TaskId } from './types';

export const BULK_JOB_ACTIONS = ['move'] as const;
export type BulkJobAction = (typeof BULK_JOB_ACTIONS)[number];

/** Tasks per page (a document holds at most 1 MiB). */
export const BULK_JOB_PAGE = 300;
/** Records are deleted after this long, when the person starts another job. */
export const BULK_JOB_KEEP_MS = 7 * 24 * 60 * 60_000;
/** A job without news for this long is not shown as running any more. */
export const BULK_JOB_STALE_MS = 30 * 60_000;

export interface StartBulkJobRequest {
  /** Made by the app. */
  jobId: string;
  action: BulkJobAction;
  projectId: ProjectId;
  toProjectId: ProjectId;
  /** Any number, all of `projectId`. Subtasks of another one in the list go with it. */
  taskIds: TaskId[];
}
export interface StartBulkJobResult {
  jobId: string;
  /** Tasks the job works through (without subtasks that go with a parent). */
  total: number;
}

/** people/{pid}/bulkJobs/{jobId}: written by the server only, read by its owner. */
export interface BulkJob<TS = unknown> {
  action: BulkJobAction;
  projectId: ProjectId;
  projectName: string;
  toProjectId: ProjectId;
  toProjectName: string;
  total: number;
  done: number;
  failed: number;
  state: 'running' | 'done';
  createdAt: TS;
  updatedAt: TS;
  finishedAt: TS | null;
  // The runner's own.
  /** Index of the next task. */
  next: number;
  /** The run working on it (`runs/{run}`): a run ends after some minutes and starts the next. */
  run: number;
  /** One run at a time: until then (ms) no other may take over. */
  leaseUntilMs: number;
  /** The task a run started at, and how often, to stop trying one that keeps failing. */
  startedAt: number;
  attempts: number;
}

/** …/pages/{n} (server only): the tasks, in the order they were selected. */
export interface BulkJobPage {
  index: number;
  tasks: { taskId: TaskId; title: string; shortId: string | null }[];
}

export type BulkJobFailureCode = MoveErrorCode | 'failed';

/** …/failures/{n}: a task that stayed where it was, read by the owner. */
export interface BulkJobFailure {
  index: number;
  projectId: ProjectId;
  taskId: TaskId;
  title: string;
  shortId: string | null;
  code: BulkJobFailureCode;
}

/**
 * Tasks without those that have one of the others above them: they go with it, and by themselves
 * they would lose their parent.
 */
export function withoutTheirSubtasks<
  T extends { id: TaskId; parentId?: TaskId | null; ancestorIds?: readonly TaskId[] | null },
>(tasks: readonly T[]): { roots: T[]; below: T[] } {
  const ids = new Set(tasks.map((t) => t.id));
  const isBelow = (t: T) =>
    (t.parentId != null && ids.has(t.parentId)) || (t.ancestorIds ?? []).some((id) => ids.has(id));
  return { roots: tasks.filter((t) => !isBelow(t)), below: tasks.filter(isBelow) };
}
