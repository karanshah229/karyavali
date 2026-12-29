/**
 * Approver (KD-94): one named person who takes tasks into Done.
 *
 * Set on a task, a project, or the project Owner's account. The nearest level that says
 * something wins, and `'none'` ("No approver") is something: it switches off what is above it.
 * Everyone else finishes their part as before, and the task then waits for the approver.
 *
 * Whether a task waits is always worked out: it is complete by its completion mode, has an approver
 * and is not in a Done status. firestore.rules (`mayFinish`) and onTaskWrite enforce the same.
 * `Task.waitingFor` only makes those tasks findable in one query, for the person who approves them:
 * a Function keeps it, a little later, so whoever reads it checks with `waitingApprover`.
 */
import { isTaskComplete } from './completion';
import { serverTimeOr, stampPatch, type Patch, type ServerTimeMarker } from './contracts';
import type { Completion, PersonId, Task } from './types';
import { ContractError, LIMITS } from './validation';

/** "No approver" on a task or project, whatever the level above says. */
export const NO_APPROVER = 'none';

/** What is needed of a project (or its card); documents read by the server may lack any of it. */
export interface ProjectForApprover {
  approver?: PersonId | null | undefined;
  ownerApprover?: PersonId | null | undefined;
  cannotApprove?: readonly PersonId[] | null | undefined;
  ownerId?: PersonId | null | undefined;
  memberIds?: readonly PersonId[] | null | undefined;
}
export interface TaskForApprover {
  approver?: PersonId | null | undefined;
  kind?: string | null | undefined;
  statusCategory?: string | null | undefined;
  completion?: Pick<Completion<unknown>, 'mode' | 'doneBy' | 'photos'> | null | undefined;
  assigneeIds?: readonly PersonId[] | null | undefined;
  /** For photos.ts. */
  needsPhoto?: boolean | null | undefined;
  creatorId?: PersonId | null | undefined;
  inheritedIds?: readonly PersonId[] | null | undefined;
}

export type ApproverLevel = 'task' | 'project' | 'account';

/** What a level says: a personId, `'none'`, or null when it leaves it to the level above. */
const said = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** The person named as approver and the level that names them; null when there is none. */
export function approverOf(
  task: TaskForApprover | null,
  project: ProjectForApprover | null | undefined,
): { personId: PersonId; level: ApproverLevel } | null {
  if (task?.kind === 'mirror') return null;
  const levels: [ApproverLevel, unknown][] = [
    ['task', task?.approver],
    ['project', project?.approver],
    ['account', project?.ownerApprover],
  ];
  for (const [level, value] of levels) {
    const personId = said(value);
    if (personId === NO_APPROVER) return null;
    if (personId) return { personId, level };
  }
  return null;
}

/** Can this person approve in the project: an Owner or Member who is on Karyavali? */
export function canApproveIn(project: ProjectForApprover, personId: PersonId): boolean {
  if (project.ownerId === personId) return true;
  return (
    (project.memberIds ?? []).includes(personId) &&
    !(project.cannotApprove ?? []).includes(personId)
  );
}

/**
 * Who approves this task now: the named person, or the project's Owner while that person can't
 * (left, a Viewer, not on Karyavali yet). Null when the task has no approver.
 */
export function decidingApprover(
  task: TaskForApprover | null,
  project: ProjectForApprover | null | undefined,
): PersonId | null {
  const named = approverOf(task, project)?.personId;
  if (!named || !project) return named ?? null;
  return canApproveIn(project, named) ? named : (project.ownerId ?? named);
}

/** May this person take the task into Done? Their role is checked elsewhere. */
export function mayFinish(
  task: TaskForApprover | null,
  project: ProjectForApprover | null | undefined,
  personId: PersonId,
): boolean {
  const approver = decidingApprover(task, project);
  return approver === null || approver === personId;
}

/** Finished by the people who do the work, and not approved yet. */
export function isWaitingForApproval(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
): boolean {
  if (task.statusCategory === 'done' || !task.completion) return false;
  return (
    approverOf(task, project) !== null && isTaskComplete(task.completion, task.assigneeIds ?? [])
  );
}

/** Whose approval the task waits for; null when it waits for nobody. */
export function waitingApprover(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
): PersonId | null {
  return isWaitingForApproval(task, project) ? decidingApprover(task, project) : null;
}

/**
 * May this Owner or Member choose the approver of this one task? The project's Owner always; the
 * task's creator while neither the project nor the account names one, and not when they are assigned
 * to it (they could take their own check away). What the Owner chose, only the Owner changes.
 */
export function mayChooseApprover(
  task: Pick<
    Task<unknown>,
    'creatorId' | 'assigneeIds' | 'inheritedIds' | 'approver' | 'approverBy'
  >,
  project: ProjectForApprover,
  personId: PersonId,
): boolean {
  if (project.ownerId === personId) return true;
  return (
    task.creatorId === personId &&
    (said(task.approver) === null || task.approverBy === personId) &&
    (project.memberIds ?? []).includes(personId) &&
    approverOf(null, project) === null &&
    !task.assigneeIds.includes(personId) &&
    !(task.inheritedIds ?? []).includes(personId)
  );
}

function checkApprover(value: unknown): PersonId | null {
  if (value === null) return null;
  // A document id: 1–128 characters, no slash (rules then check it is one of the people).
  if (typeof value !== 'string' || !/^[^/]{1,128}$/.test(value))
    throw new ContractError('required', 'approver');
  return value;
}

/** Choose the approver of a task: a person, `NO_APPROVER`, or null for "Same as the project". */
export function setTaskApprover<TS = ServerTimeMarker>(
  actorId: PersonId,
  approver: PersonId | null,
  now?: TS,
): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), {
    approver: checkApprover(approver),
    approverBy: actorId,
  });
}

/** The same for a project (null: "Same as my account"). */
export function projectApproverField(approver: PersonId | null): { approver: PersonId | null } {
  return { approver: checkApprover(approver) };
}

/** What an account names: a person or nobody. "No approver" is the same as nothing there. */
export function accountApproverOf(
  prefs: { approver?: unknown } | null | undefined,
): PersonId | null {
  const value = said(prefs?.approver);
  return value === NO_APPROVER ? null : value;
}

/**
 * The approver of every project you own that names none itself: people/{pid}/prefs/main, merged. The
 * server copies it to those projects (`ownerApprover`), where the rules and the members read it.
 */
export function setAccountApprover<TS = ServerTimeMarker>(
  approver: PersonId | null,
  now?: TS,
): { approver: PersonId | null; updatedAt: TS } {
  return {
    approver: accountApproverOf({ approver: checkApprover(approver) }),
    updatedAt: serverTimeOr(now),
  };
}

/** "Send back": the task is open again, everyone's part is cleared, with an optional reason. */
export function sendBackTask<TS = ServerTimeMarker>(
  actorId: PersonId,
  reason?: string | null,
  now?: TS,
  /** KD-91: the task has photos to finish, which are cleared too. */
  hadPhotos = false,
): Patch<TS> {
  const t = serverTimeOr(now);
  const text = reason?.trim() || null;
  if (text && text.length > LIMITS.sentBackReason)
    throw new ContractError('too_long', 'sentBack.reason');
  return stampPatch(actorId, t, {
    'completion.doneBy': {},
    ...(hadPhotos ? { 'completion.photos': {} } : {}),
    sentBack: { by: actorId, at: t, reason: text },
  });
}
