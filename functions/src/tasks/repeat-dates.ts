/**
 * KD-86, once, when the app that shows repeats without a due date goes live: take the due date off
 * every repeating task ("Remove dates", the owner). Its schedule goes on from the day it was due, so
 * a task due on a Friday that repeats every week still comes on Fridays. Run it with
 * functions/scripts/repeat-dates.mjs after the index and functions of KD-86 are deployed.
 *
 * - The old date is kept in `dueBeforeRepeat` on the task; `undo` puts it back.
 * - From this run on the server takes off a due date that an older app sets with a repeat
 *   (REPEAT_SETTINGS); before it, repeating tasks with a date work as they did. `undo` ends that first,
 *   or the server would take the dates off again.
 * - Finished tasks are left alone, also one whose next was never made: it would get one now.
 * - Safe to run twice, and each write checks the task again. The tasks are gone through once more
 *   after the switch, for what was written meanwhile.
 * - No History (`repeat_dates_removed` in audit/diff.ts: one decision for all tasks, nobody edited
 *   each of them), no notification, no rules, no updatedAt change. Linked tasks follow by themselves.
 */
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import { COL, type Recurrence, type ServerWriteStamp } from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { REPEAT_SETTINGS, repeatsHaveNoDueDate } from './recurrence';
import { dueDayOf, repeatOf, withoutDue } from './repeat-plan';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * spent: its next one exists, or it was the last; finished: done, without a next one; noDate: nothing
 * to take off; unreadable: a repeat whose days can't be counted; todo: loses its date.
 */
export type RepeatDateStatus = 'spent' | 'finished' | 'noDate' | 'unreadable' | 'todo';

export interface RepeatDatesCounts extends Record<RepeatDateStatus, number> {
  /** Tasks with a repeat. */
  repeating: number;
  /** Written this run (0 in a dry run). */
  written: number;
}

export interface RepeatDatesUndoCounts {
  /** Tasks whose old date is kept. */
  saved: number;
  /** Still open, repeating and without a date: these get it back. */
  todo: number;
  /** Finished, stopped or given another date since: left as they are. */
  left: number;
  written: number;
}

export function classifyRepeat(task: DocData): RepeatDateStatus {
  const rec = task.recurrence as Partial<Recurrence>;
  if (rec.nextTaskId || rec.lastOne === true) return 'spent';
  if (task.statusCategory === 'done') return 'finished';
  if (!isSet(task.dueAt)) return 'noDate';
  const live = repeatOf(task);
  return live && dueDayOf(task, live.tz) ? 'todo' : 'unreadable';
}

const stamp = (reason: string, nowMs: number): ServerWriteStamp => ({
  kind: 'system',
  id: `${reason}_${nowMs}`,
  reason,
});

/** Every task with a repeat, project by project. */
async function eachRepeat(
  db: Firestore,
  work: (task: DocData, ref: DocumentReference) => Promise<void>,
): Promise<void> {
  for (const project of (await db.collection(COL.projects).select().get()).docs) {
    const { docs } = await project.ref
      .collection(COL.tasks)
      .where('recurrence.seriesId', '>', '')
      .get();
    for (const d of docs) if (!isSet(d.get('movedTo'))) await work(d.data(), d.ref);
  }
}

/** Write what `plan` says about the task as it is now. */
const rewrite = (
  db: Firestore,
  ref: DocumentReference,
  plan: (task: DocData) => DocData | null,
): Promise<boolean> =>
  db.runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data();
    const update = now ? plan(now) : null;
    if (update) tx.update(ref, update);
    return !!update;
  });

function removal(task: DocData, nowMs: number): DocData | null {
  if (!isSet(task.recurrence) || classifyRepeat(task) !== 'todo') return null;
  const rec = task.recurrence as Recurrence;
  return {
    ...withoutDue(task, rec),
    dueBeforeRepeat: {
      dueAt: task.dueAt,
      dueHasTime: task.dueHasTime === true,
      dueDate: task.dueDate ?? null,
      on: rec.anchor.on ?? null,
    },
    serverWrite: stamp('repeat_dates_removed', nowMs),
  };
}

/** Count, and with `write` remove, the due dates of repeating tasks. */
export async function removeRepeatDates(
  db: Firestore,
  nowMs: number,
  opts: { write: boolean },
): Promise<RepeatDatesCounts> {
  const pass = async () => {
    const counts: RepeatDatesCounts = {
      repeating: 0,
      spent: 0,
      finished: 0,
      noDate: 0,
      unreadable: 0,
      todo: 0,
      written: 0,
    };
    await eachRepeat(db, async (task, ref) => {
      counts.repeating++;
      const status = classifyRepeat(task);
      counts[status]++;
      if (status !== 'todo' || !opts.write) return;
      if (await rewrite(db, ref, (now) => removal(now, nowMs))) counts.written++;
    });
    return counts;
  };
  const counts = await pass();
  if (!opts.write) return counts;
  await db.doc(REPEAT_SETTINGS).set({ noDueDate: true, at: Timestamp.fromMillis(nowMs) });
  const late = await pass();
  return { ...counts, todo: counts.todo + late.todo, written: counts.written + late.written };
}

function restoration(task: DocData, nowMs: number): DocData | null {
  const old = task.dueBeforeRepeat as DocData | null | undefined;
  if (!old || !repeatOf(task) || task.statusCategory === 'done' || isSet(task.dueAt)) return null;
  return {
    dueAt: old.dueAt,
    dueHasTime: old.dueHasTime === true,
    dueDate: old.dueDate ?? null,
    'recurrence.anchor.on': old.on ?? FieldValue.delete(),
    dueBeforeRepeat: FieldValue.delete(),
    serverWrite: stamp('repeat_dates_restored', nowMs),
  };
}

/**
 * Put the old dates back on tasks that are still open and still repeat. Tasks made or finished since
 * go on without a date. Keep the functions of KD-86: older ones stop the repeat of a task without one.
 */
export async function restoreRepeatDates(
  db: Firestore,
  nowMs: number,
  opts: { write: boolean },
): Promise<RepeatDatesUndoCounts> {
  if (opts.write && (await repeatsHaveNoDueDate(db)))
    await db.doc(REPEAT_SETTINGS).set({ noDueDate: false, at: Timestamp.fromMillis(nowMs) });
  const counts: RepeatDatesUndoCounts = { saved: 0, todo: 0, left: 0, written: 0 };
  await eachRepeat(db, async (task, ref) => {
    if (!isSet(task.dueBeforeRepeat)) return;
    counts.saved++;
    if (!restoration(task, nowMs)) {
      counts.left++;
      return;
    }
    counts.todo++;
    if (opts.write && (await rewrite(db, ref, (now) => restoration(now, nowMs)))) counts.written++;
  });
  return counts;
}
