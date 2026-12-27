/**
 * KD-94 Approver, server side: pure decisions (no Firebase imports). The rules themselves are in
 * packages/shared/src/approver.ts; firestore.rules enforces the same for people's own writes.
 */
import {
  decidingApprover,
  isTaskComplete,
  isWaitingForApproval,
  mayFinishWithoutPhoto,
  needsPhoto,
  sortColumns,
  waitingApprover,
  writeOriginOf,
  type ProjectForApprover,
  type TaskForApprover,
} from '@karyavali/shared';
import { valuesEqual } from '../lib/equality';
import { landingColumn, type ProjectInfo } from '../tasks/integrity';

type Doc = Record<string, unknown>;

/** `serverWrite.reason` of a choice that comes along with a task and is no change to it. */
export const APPROVER_CARRIED = 'approver_carried';
/** …and of tasks that become done because nobody approves them any more. */
export const APPROVER_REMOVED = 'approver_removed';

const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];

/** What approving needs of a stored project. */
export function approvalOf(project: Doc | null | undefined): ProjectForApprover {
  return {
    approver: text(project?.approver),
    ownerApprover: text(project?.ownerApprover),
    ownerId: text(project?.ownerId),
    memberIds: strings(project?.memberIds),
    cannotApprove: strings(project?.cannotApprove),
  };
}

/** The same of a stored task. */
export function taskForApprover(task: Doc): TaskForApprover {
  return {
    approver: text(task.approver),
    kind: text(task.kind),
    statusCategory: text(task.statusCategory),
    completion: completionOf(task),
    assigneeIds: strings(task.assigneeIds),
    inheritedIds: strings(task.inheritedIds),
    creatorId: text(task.creatorId),
    needsPhoto: task.needsPhoto === true,
  };
}

export function completionOf(task: Doc) {
  const c = task.completion as
    | { mode?: unknown; doneBy?: Record<string, unknown>; photos?: Record<string, string> }
    | undefined;
  return {
    mode: c?.mode === 'all' ? ('all' as const) : ('any' as const),
    doneBy: c?.doneBy ?? {},
    photos: c?.photos ?? {},
  };
}

/**
 * KD-91 `Task.waitingFor`: whose approval a stored task waits for. A deleted or archived task (also
 * one that was moved away: it is deleted here) waits for nobody.
 */
export function waitingForOf(task: Doc, project: ProjectForApprover): string | null {
  if (task.kind === 'mirror' || task.archived === true || task.deletedAt != null) return null;
  return waitingApprover(taskForApprover(task), project);
}

export const waitsForApproval = (task: Doc, project: ProjectForApprover): boolean =>
  isWaitingForApproval(taskForApprover(task), project);

/**
 * Someone who may not finish it like this (it has an approver, or needs a photo: KD-91) put the
 * task in a Status that counts as done, under another type
 * (rules see only the type the app says), or in a deleted one whose tasks go to such a Status.
 * Where it goes back to, or null when there is nothing wrong.
 *
 * Only for a person's own move: tasks of a Status that the Owner deletes or retypes go along.
 */
export function refusedFinish(
  before: Doc | null,
  after: Doc | null,
  statuses: ProjectInfo,
  project: ProjectForApprover,
): Doc | null {
  if (!after || after.kind === 'mirror') return null;
  const origin = writeOriginOf(before, after);
  // The first tasks of a template are written by the app, so by a person.
  if (origin !== 'person' && !(!before && origin === 'template')) return null;
  if (before && valuesEqual(before.columnId, after.columnId)) return null;
  const categoryOf = (d: Doc) => landingColumn(d, statuses)?.category ?? d.statusCategory;
  if (categoryOf(after) !== 'done') return null;
  // The rules checked that this person may finish it.
  if (after.statusCategory === 'done') return null;
  if (before && categoryOf(before) === 'done') return null;
  const by = text(after.lastModifiedBy);
  // As it was before the write, like the rules.
  if (!by || mayFinishWithoutPhoto(taskForApprover(before ?? after), project, by)) return null;
  if (before)
    return {
      columnId: before.columnId,
      statusCategory: categoryOf(before),
      order: before.order,
    };
  const open = sortColumns(statuses.columns).find((c) => c.category === 'open');
  return open ? { columnId: open.id, statusCategory: open.category } : null;
}

/**
 * The task sits in a Status that counts as done under another type, has an approver or needs a photo, and this write
 * did not put it there: the write that did decides (`refusedFinish`), so its type stays as it is.
 */
export function leavesTypeAlone(
  before: Doc | null,
  after: Doc,
  task: Doc,
  project: ProjectForApprover,
): boolean {
  const movedHere =
    valuesEqual(after.columnId, task.columnId) && !valuesEqual(before?.columnId, task.columnId);
  const t = taskForApprover(task);
  return !movedHere && (needsPhoto(t) || decidingApprover(t, project) !== null);
}

/** An approver's task left Done and would be waiting again at once: everyone starts over. */
export function reopenedComplete(
  before: Doc | null,
  after: Doc,
  project: ProjectForApprover,
): boolean {
  return (
    before?.statusCategory === 'done' &&
    after.statusCategory !== 'done' &&
    waitsForApproval(after, project)
  );
}

/** What a changed approver means for one open task. */
export function handover(
  task: Doc,
  before: ProjectForApprover,
  now: ProjectForApprover,
): { to: string } | 'complete' | null {
  const t = taskForApprover(task);
  if (t.kind === 'mirror' || !isTaskComplete(completionOf(task), strings(task.assigneeIds)))
    return null;
  const was = decidingApprover(t, before);
  const is = decidingApprover(t, now);
  if (was === is) return null;
  return is === null ? 'complete' : { to: is };
}
