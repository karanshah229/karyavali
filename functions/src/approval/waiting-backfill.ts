/**
 * KD-91 one-time backfill of `Task.waitingFor` on tasks that wait for approval already. onTaskWrite
 * and `settleApprover` keep it from now on, but only when something changes. Run it with
 * functions/scripts/waiting-backfill.mjs after the rules, indexes and functions are deployed.
 *
 * Safe to repeat: only tasks where it is wrong are written, and a task that changes meanwhile is put
 * right by its own event. No History, notification or updatedAt change.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { approverOf, COL } from '@karyavali/shared';
import { approvalOf, waitingForOf } from './plan';
import { mayWait, storeWaitingFor } from './service';
import { syncMemberIds } from '../projects/service';

export interface WaitingBackfillCounts {
  projects: number;
  /** Open tasks read; only those that can have an approver. */
  tasks: number;
  waiting: number;
  /** Tasks where the stored one differs. */
  todo: number;
  /** Written this run (0 in a dry run). */
  written: number;
}

/** Go through every project; with `write`, store what differs. */
export async function backfillWaiting(
  db: Firestore,
  opts: { write: boolean; log?: (line: string) => void },
): Promise<WaitingBackfillCounts> {
  const counts: WaitingBackfillCounts = { projects: 0, tasks: 0, waiting: 0, todo: 0, written: 0 };
  for (const project of (await db.collection(COL.projects).get()).docs) {
    counts.projects++;
    let approval = approvalOf(project.data());
    const { docs } = await mayWait(
      project.ref.collection(COL.tasks),
      !!approverOf(null, approval),
    ).get();
    // Named before anyone noted who can't approve there. A dry run leaves the project alone.
    if (opts.write && docs.length && !project.get('cannotApprove')) {
      await syncMemberIds(db, project.id);
      approval = approvalOf((await project.ref.get()).data());
    }
    counts.tasks += docs.length;
    counts.waiting += docs.filter((d) => waitingForOf(d.data(), approval)).length;
    const todo = docs.filter(
      (d) => waitingForOf(d.data(), approval) !== (d.get('waitingFor') ?? null),
    );
    counts.todo += todo.length;
    for (const d of todo) opts.log?.(d.ref.path);
    if (opts.write) counts.written += await storeWaitingFor(db, todo, approval);
  }
  return counts;
}
