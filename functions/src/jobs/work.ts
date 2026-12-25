import type { Firestore } from 'firebase-admin/firestore';
import type { BulkJobFailureCode } from '@karyavali/shared';
import type { NotifyEvent } from '../notify/plan';

/** One task of a job, as the action's own code gets it. */
export interface JobItem {
  personId: string;
  projectId: string;
  toProjectId: string;
  taskId: string;
}

/** Thrown by an action for a task it may not or cannot do: no use trying again. */
export class JobRefused extends Error {
  constructor(readonly code: BulkJobFailureCode) {
    super(code);
  }
}

/** What an action adds to the runner. */
export interface JobWork {
  /** Throws what the person should know before anything starts. */
  check(db: Firestore, job: Omit<JobItem, 'taskId'>): Promise<{ from: string; to: string }>;
  /** Does one task, or the rest of it when an earlier try stopped half way. */
  run(db: Firestore, item: JobItem): Promise<NotifyEvent[]>;
  /** Takes back what a task that failed left behind. True: there is nothing to take back, it was done. */
  undo(db: Firestore, item: JobItem): Promise<boolean>;
}
