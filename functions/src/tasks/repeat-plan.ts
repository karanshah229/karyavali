/**
 * KD-86, a repeating task has no due date: the pure planning of the fields onTaskWrite keeps on it
 * (.ai/rfcs/KD-86-repeat-without-due-date.md). No Firestore access here.
 */
import { Timestamp } from 'firebase-admin/firestore';
import {
  dueParts,
  isValidTimeZone,
  nextRepeatDay,
  parseYmd,
  recurrenceRuleOf,
  repeatDayStart,
  stillRepeats,
  ymdKey,
  zonedYmd,
  type Recurrence,
} from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { valuesEqual } from '../lib/equality';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;
const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

/** Its repeat, when finishing the task is to bring a next one and its days can be counted. */
export function repeatOf(task: DocData | null | undefined): Recurrence | null {
  if (!task || task.kind === 'mirror' || isSet(task.movedTo)) return null;
  const rec = task.recurrence as Recurrence | null | undefined;
  return rec && stillRepeats(rec) && isValidTimeZone(rec.tz) && isSet(rec.ends) && isSet(rec.anchor)
    ? rec
    : null;
}

/** The day of the task's due date in the repeat's zone, `YYYY-MM-DD`. */
export function dueDayOf(task: DocData | null | undefined, tz: string): string | null {
  const dueAtMs = ms(task?.dueAt);
  if (dueAtMs === null) return null;
  const due = {
    dueAtMs,
    dueHasTime: task?.dueHasTime === true,
    dueDate: (task?.dueDate as string | null | undefined) ?? null,
  };
  return ymdKey(dueParts(due, tz).date);
}

/** Takes the due date off; the schedule goes on from the day it was due. */
export function withoutDue(task: DocData, rec: Recurrence): DocData {
  return {
    dueAt: null,
    dueHasTime: false,
    dueDate: null,
    'recurrence.anchor.on': dueDayOf(task, rec.tz),
  };
}

/**
 * The schedule day of a repeat without a due date (`anchor.on`), as it should be after this write.
 * Null: not known from this write. The event of another one sets it, and may come after this one: of
 * the write that set the repeat, or that took the due date off. Today in its place would look like a
 * day that somebody has set.
 */
function scheduleDay(
  before: DocData | null,
  rec: Recurrence,
  opts: { atMs: number; dated: boolean },
): string | null {
  const old = before?.recurrence as Partial<Recurrence> | null | undefined;
  const sameSeries = !!old && old.seriesId === rec.seriesId;
  const was = sameSeries ? (old.anchor?.on ?? null) : null;
  const now = rec.anchor.on ?? null;
  // The due date was removed, and nobody has set the day since: it was the day of the due date.
  if (now === was) {
    const due = dueDayOf(before, rec.tz);
    if (due) return due;
  }
  if (parseYmd(now)) return now;
  // Apps that don't know the field write the repeat without it.
  if (parseYmd(was)) return was;
  // The day the repeat was set.
  return sameSeries || opts.dated ? null : ymdKey(zonedYmd(opts.atMs, rec.tz));
}

/**
 * What a task needs so that its repeat works without a due date, or {}:
 * - with `noDueDate` (the dates of repeating tasks have been removed), a due date is taken off
 *   again: apps up to 0.7.0 still set one with a repeat. A task that was finished before stays as it
 *   is: nobody expects a next one of it now;
 * - `recurrence.anchor.on`;
 * - `nextRepeatAt` and `nextRepeatFrom` while a finished one waits for its next.
 *
 * `atMs` is the time of the write, `dated` whether it left a due date on the task. `before` is from
 * that write, `task` is as it is now.
 */
export function planRepeatFixes(
  before: DocData | null,
  task: DocData,
  opts: { atMs: number; noDueDate: boolean; dated: boolean },
): DocData {
  const nothingWaits: DocData = {};
  for (const f of ['nextRepeatAt', 'nextRepeatFrom']) if (isSet(task[f])) nothingWaits[f] = null;
  if (task.kind === 'mirror' || isSet(task.movedTo)) return {};
  // The job that made the next one clears them when it has done the rest (makeDueRepeats).
  if ((task.recurrence as Partial<Recurrence> | null | undefined)?.nextTaskId) return {};
  const rec = repeatOf(task);
  if (!rec) return nothingWaits;
  const deleted = isSet(task.deletedAt);

  const done = task.statusCategory === 'done';
  const finishes = !!before && before.statusCategory !== 'done';
  const ruleChanged =
    !!before && !valuesEqual(recurrenceRuleOf(before.recurrence), recurrenceRuleOf(rec));
  const own: DocData = {};
  let on: string | null;
  if (isSet(task.dueAt)) {
    if (deleted) return nothingWaits;
    const changedNow =
      !!before && (finishes || ruleChanged || !valuesEqual(before.dueAt, task.dueAt));
    if (!opts.noDueDate || (done && !changedNow)) return done ? {} : nothingWaits;
    Object.assign(own, withoutDue(task, rec));
    on = own['recurrence.anchor.on'] as string;
  } else {
    on = scheduleDay(before, rec, opts);
    if (on !== (rec.anchor.on ?? null)) own['recurrence.anchor.on'] = on;
  }
  if (!done || deleted) return { ...own, ...nothingWaits };

  const from = ms(task.nextRepeatFrom);
  const finishedNow = finishes && opts.atMs > (from ?? 0);
  // Finished before its day was known (`scheduleDay`): worked out again now that it is.
  const dayChanged = 'recurrence.anchor.on' in own;
  if (isSet(task.nextRepeatAt) && !finishedNow && !ruleChanged && !dayChanged) return own;
  const fromMs = finishedNow || from === null ? opts.atMs : from;
  const day = nextRepeatDay({ ...rec, anchor: { ...rec.anchor, on } }, fromMs);
  // The last one: `endRepeat` says so.
  if (!day) return { ...own, ...nothingWaits };
  const next = {
    nextRepeatAt: Timestamp.fromMillis(repeatDayStart(day, rec.tz)),
    nextRepeatFrom: Timestamp.fromMillis(fromMs),
  };
  for (const [k, v] of Object.entries(next)) if (!valuesEqual(task[k], v)) own[k] = v;
  return own;
}

/**
 * A finished task without a due date whose series ends with it, not noted yet. Without `anchor.on`
 * it is not known: `planRepeatFixes` sets that, which comes as an event of its own.
 */
export function endsHere(task: DocData | null | undefined, atMs: number): boolean {
  const rec = repeatOf(task);
  if (!rec || !task || task.statusCategory !== 'done') return false;
  if (!rec.anchor.on || isSet(task.dueAt) || isSet(task.deletedAt) || isSet(task.nextRepeatAt))
    return false;
  return nextRepeatDay(rec, atMs) === null;
}
