/**
 * Bulk actions the server does as a job (KD-48 RFC, "Large selections"): Move to another project
 * (KD-62), Make a copy and Show in another project (KD-63).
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
import type { ProjectId, TaskId, TaskSource } from './types';

export const BULK_JOB_ACTIONS = ['move', 'copy', 'link'] as const;
export type BulkJobAction = (typeof BULK_JOB_ACTIONS)[number];

/** Tasks per page (a document holds at most 1 MiB). */
export const BULK_JOB_PAGE = 300;
/** Records are deleted after this long, when the person starts another job. */
export const BULK_JOB_KEEP_MS = 7 * 24 * 60 * 60_000;
/** A job without news for this long is not shown as running any more. */
export const BULK_JOB_STALE_MS = 30 * 60_000;

/** Make a copy: what the copies take along, for all tasks the same (the switches of T16). */
export interface BulkCopyOptions {
  subtasks: boolean;
  checklist: boolean;
  assignees: boolean;
}

interface BulkJobStart {
  /** Made by the app. */
  jobId: string;
  toProjectId: ProjectId;
}
/** Tasks of one project. Subtasks of another one in the list go with it. */
export interface StartMoveJobRequest extends BulkJobStart {
  action: 'move';
  projectId: ProjectId;
  taskIds: TaskId[];
}
/** Tasks of any projects. With `copy.subtasks`, subtasks of another one in the list go with it. */
export interface StartCopyJobRequest extends BulkJobStart {
  action: 'copy';
  tasks: TaskSource[];
  copy: BulkCopyOptions;
}
/** Tasks of any projects, each shown as a Linked task. */
export interface StartLinkJobRequest extends BulkJobStart {
  action: 'link';
  tasks: TaskSource[];
}
/** Any number of tasks. */
export type StartBulkJobRequest = StartMoveJobRequest | StartCopyJobRequest | StartLinkJobRequest;
export interface StartBulkJobResult {
  jobId: string;
  /** Tasks the job works through (without subtasks that go with a parent). */
  total: number;
}

/** people/{pid}/bulkJobs/{jobId}: written by the server only, read by its owner. */
export interface BulkJob<TS = unknown> {
  action: BulkJobAction;
  /** Null: the tasks are of several projects (each has its own in the pages). */
  projectId: ProjectId | null;
  projectName: string | null;
  /** action `copy` only. */
  copy?: BulkCopyOptions;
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
  tasks: BulkJobTask[];
}
export interface BulkJobTask {
  projectId: ProjectId;
  projectName: string | null;
  taskId: TaskId;
  /** Empty when the person can't see the task: they read it in `failures`. */
  title: string;
  shortId: string | null;
}

export type BulkJobFailureCode =
  | MoveErrorCode
  /** They can't see the task, or (link) see it only through a task above it. */
  | 'no_access'
  /** link: that project shows it already. */
  | 'already_here'
  | 'failed';

/** …/failures/{n}: a task that could not be done, read by the owner. */
export interface BulkJobFailure extends BulkJobTask {
  index: number;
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
