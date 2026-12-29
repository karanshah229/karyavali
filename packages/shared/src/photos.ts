/**
 * Needs a photo (KD-91): finishing a task takes a new photo from whoever finishes it.
 *
 * Someone finishes by adding a photo: the attachment and their entry in `completion.photos` are
 * written together, which works offline. Their part (`completion.doneBy`) is added by the server
 * once the picture has arrived, so everything that looks at `doneBy` is right without knowing about
 * photos: completion, the approver, reminders, History. In between they wait for the photo.
 *
 * The approver, or without one the project's Owner and the task's creator, can finish without it.
 * firestore.rules enforce all of this; onTaskWrite puts back what they can't see.
 */
import {
  decidingApprover,
  isWaitingForApproval,
  mayFinish,
  type ProjectForApprover,
  type TaskForApprover,
} from './approver';
import { isTaskComplete } from './completion';
import { serverTimeOr, stampPatch, type Patch, type ServerTimeMarker } from './contracts';
import type { PersonId } from './types';
import { ContractError } from './validation';

export function needsPhoto(task: TaskForApprover | null | undefined): boolean {
  return task?.needsPhoto === true && task.kind !== 'mirror';
}

/** Finished with a photo that has not arrived yet. */
export function waitsForPhotoOf(task: TaskForApprover, personId: PersonId): boolean {
  return (
    task.statusCategory !== 'done' &&
    !!task.completion?.photos?.[personId] &&
    !(personId in (task.completion.doneBy ?? {}))
  );
}

/** Everyone whose photo has not arrived yet; when everyone completes, only the people assigned. */
export function waitingPhotoIds(task: TaskForApprover): PersonId[] {
  const parts = task.completion?.mode === 'all' ? (task.assigneeIds ?? []) : null;
  return Object.keys(task.completion?.photos ?? {}).filter(
    (id) => waitsForPhotoOf(task, id) && (!parts?.length || parts.includes(id)),
  );
}

/** Everybody has finished, and a photo that this needs has not arrived yet. */
export function isWaitingForPhoto(task: TaskForApprover): boolean {
  const late = waitingPhotoIds(task);
  if (late.length === 0 || task.kind === 'mirror') return false;
  const doneBy = {
    ...task.completion?.doneBy,
    ...Object.fromEntries(late.map((id) => [id, true])),
  };
  return isTaskComplete({ mode: task.completion?.mode ?? 'any', doneBy }, task.assigneeIds ?? []);
}

const assignedTo = (task: TaskForApprover, personId: PersonId): boolean =>
  (task.assigneeIds ?? []).includes(personId) || (task.inheritedIds ?? []).includes(personId);

/** The project's Owner, or the task's creator while they are not the one who does the work. */
const givesTheWork = (
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
  personId: PersonId,
): boolean =>
  project?.ownerId === personId ||
  (task.creatorId === personId &&
    (project?.memberIds ?? []).includes(personId) &&
    !assignedTo(task, personId));

/**
 * May this person finish the task without a photo? Its approver, or without one the Owner and the
 * creator. True for a task that needs none and that they may finish.
 */
export function mayFinishWithoutPhoto(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
  personId: PersonId,
): boolean {
  if (!needsPhoto(task) || decidingApprover(task, project) !== null)
    return mayFinish(task, project, personId);
  return givesTheWork(task, project, personId);
}

/** It would be finished without the photo it needs: everyone's has arrived once it waits for approval. */
export function lacksPhoto(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
): boolean {
  return needsPhoto(task) && task.statusCategory !== 'done' && !isWaitingForApproval(task, project);
}

/**
 * May this Owner or Member switch "Needs a photo"? The Owner and the creator; a creator who is
 * assigned to the task can only turn it on.
 */
export function maySwitchNeedsPhoto(
  task: TaskForApprover,
  project: ProjectForApprover,
  personId: PersonId,
): boolean {
  return (
    givesTheWork(task, project, personId) || (task.creatorId === personId && !needsPhoto(task))
  );
}

/**
 * May this person take the task out of its project? Not when someone else decides when it is done:
 * they could finish it in a project of their own.
 */
export function mayMoveOut(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
  personId: PersonId,
): boolean {
  return project?.ownerId === personId || mayFinishWithoutPhoto(task, project, personId);
}

export function setNeedsPhoto<TS = ServerTimeMarker>(
  actorId: PersonId,
  value: boolean,
  now?: TS,
): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), { needsPhoto: value });
}

/** My part of the task, finished with this new attachment. Write both in one batch. */
export function finishWithPhoto<TS = ServerTimeMarker>(
  actorId: PersonId,
  attachmentId: string,
  now?: TS,
): Patch<TS> {
  if (!attachmentId || attachmentId.includes('/')) throw new ContractError('invalid', 'photos');
  return stampPatch(actorId, serverTimeOr(now), {
    [`completion.photos.${actorId}`]: attachmentId,
  });
}

/** The uploader's phone, after the upload of such a photo: the server checks that it is there. */
export function photoUploaded<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { uploadedAt: t });
}
