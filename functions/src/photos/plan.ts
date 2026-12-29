/**
 * KD-91 Needs a photo, server side: pure decisions (no Firebase imports). How it works is in
 * packages/shared/src/photos.ts.
 */
import {
  isTaskComplete,
  lacksPhoto,
  needsPhoto,
  type PersonId,
  type ProjectForApprover,
} from '@karyavali/shared';
import { completionOf, taskForApprover } from '../approval/plan';

type Doc = Record<string, unknown>;

const isDone = (d: Doc): boolean => d.statusCategory === 'done';

/** Whose photo this attachment is, or null. A new number takes the entry over, not the upload. */
export function photoOwner(task: Doc, attachmentId: string): PersonId | null {
  const { photos } = completionOf(task);
  return Object.keys(photos).find((id) => photos[id] === attachmentId) ?? null;
}

/** This photo has arrived: whose part of the task is done now, or null. */
export function arrivedFor(task: Doc, attachmentId: string): PersonId | null {
  const who = photoOwner(task, attachmentId);
  return who && !isDone(task) && !(who in completionOf(task).doneBy) ? who : null;
}

/**
 * This photo was deleted: whose part of the task is open again, or null. A done task stays done, and
 * so does a finished part once no photo is needed any more.
 */
export function reopenedFor(task: Doc, attachmentId: string): PersonId | null {
  const who = isDone(task) ? null : photoOwner(task, attachmentId);
  if (!who) return null;
  return needsPhoto(taskForApprover(task)) || !(who in completionOf(task).doneBy) ? who : null;
}

/** What the photos to finish need after a write of the task. */
export function photoFixes(
  before: Doc | null,
  task: Doc,
): { drop: PersonId[]; finish: PersonId[] } {
  const now = completionOf(task);
  const was = completionOf(before ?? {});
  const drop: PersonId[] = [];
  const finish: PersonId[] = [];
  if (isDone(task)) return { drop, finish };
  for (const [id, photo] of Object.entries(now.photos)) {
    if (id in now.doneBy) continue;
    // Their part was taken back, or the task was reopened: the next time takes a new photo.
    const old = was.photos[id] === photo && !!before;
    if (old && (isDone(before) || id in was.doneBy)) drop.push(id);
    // No photo is needed any more, and they had finished.
    else if (before?.needsPhoto === true && task.needsPhoto !== true) finish.push(id);
  }
  return { drop, finish };
}

/** It was finished without (one of) the photos it needs. */
export function finishedWithoutPhoto(
  before: Doc,
  after: Doc,
  project: ProjectForApprover,
): boolean {
  if (!isDone(after) || !lacksPhoto(taskForApprover(before), project)) return false;
  const { mode, doneBy, photos } = completionOf(after);
  const assignees = (Array.isArray(after.assigneeIds) ? after.assigneeIds : []) as PersonId[];
  const withPhoto = Object.fromEntries(Object.entries(doneBy).filter(([id]) => id in photos));
  return !isTaskComplete({ mode, doneBy: withPhoto }, assignees);
}
