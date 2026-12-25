/**
 * Time spent (M3, ux-spec 12A.13, E52): History for time entries and the
 * task's totals (`timeLoggedMinutes`, `timeByPerson`), recomputed from the
 * live entries so retries and out-of-order deliveries always settle.
 * Never notified.
 */
import { type Firestore } from 'firebase-admin/firestore';
import { COL, timeTotals, type TimeLog } from '@karyavali/shared';
import type { AuditDraft, DocData } from '../audit/diff';
import { valuesEqual } from '../lib/equality';
import { untilSettled } from '../lib/events';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** History for a time entry write. */
export function diffTimeLog(
  logId: string,
  before: DocData | null,
  after: DocData | null,
): AuditDraft[] {
  if (!after) return [];
  if (!before) {
    if (isSet(after.deletedAt)) return [];
    return [
      {
        type: 'time_logged',
        field: 'timeLogs',
        old: null,
        new: num(after.minutes),
        meta: {
          logId,
          personId: str(after.personId),
          minutes: num(after.minutes),
          workDate: str(after.workDate),
        },
      },
    ];
  }
  if (isSet(before.deletedAt)) return [];
  if (isSet(after.deletedAt))
    return [
      {
        type: 'time_deleted',
        field: 'timeLogs',
        old: num(before.minutes),
        new: null,
        meta: { logId, minutes: num(before.minutes), workDate: str(before.workDate) },
      },
    ];
  if (before.minutes === after.minutes && before.workDate === after.workDate) return [];
  return [
    {
      type: 'time_edited',
      field: 'timeLogs',
      old: num(before.minutes),
      new: num(after.minutes),
      meta: {
        logId,
        oldMinutes: num(before.minutes),
        newMinutes: num(after.minutes),
        oldWorkDate: str(before.workDate),
        newWorkDate: str(after.workDate),
      },
    },
  ];
}

/** Recompute the task's totals from its live entries. Returns true when they changed. */
export async function syncTimeTotals(
  db: Firestore,
  projectId: string,
  taskId: string,
): Promise<boolean> {
  return untilSettled(() => syncTimeTotalsOnce(db, projectId, taskId));
}

async function syncTimeTotalsOnce(
  db: Firestore,
  projectId: string,
  taskId: string,
): Promise<boolean> {
  const taskRef = db.collection(COL.projects).doc(projectId).collection(COL.tasks).doc(taskId);
  const logs = await taskRef.collection(COL.timeLogs).get();
  const totals = timeTotals(
    logs.docs.map((d) => d.data() as Pick<TimeLog<unknown>, 'personId' | 'minutes' | 'deletedAt'>),
  );
  return db.runTransaction(async (tx) => {
    const task = await tx.get(taskRef);
    if (!task.exists || isSet(task.get('movedTo'))) return false;
    if (
      (task.get('timeLoggedMinutes') ?? 0) === totals.total &&
      valuesEqual(task.get('timeByPerson') ?? {}, totals.byPerson)
    )
      return false;
    tx.update(taskRef, { timeLoggedMinutes: totals.total, timeByPerson: totals.byPerson });
    return true;
  });
}
