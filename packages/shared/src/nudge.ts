/**
 * KD-39 Nudge: anyone who can change an open task's Status reminds its assignees to finish it (T3
 * ⋯ "Nudge"), members of the project or not. That is the change-Status right of ux-spec 12.1
 * (`taskPermissions(taskAccess(..)).changeStatus`): the project's Owner and Members, and anyone
 * assigned to the task (Viewers and people outside the project included); firestore.rules let the
 * same people move the Status (`editorUpdate` → `canEdit(projectId)`, or `assigneeUpdate` →
 * `isTaskPerson()`: the caller is in the task's `assigneeIds`).
 * The `nudgeTask` callable checks everything here again on the server and fans out an Inbox row
 * and a push ("{actor} nudged you: {task}") to each assignee other than the nudger who is on
 * Karyavali and has not done their part. Once per task per day per person who nudges, in their
 * time zone (decisions-log KD-39).
 *
 * Who writes what:
 * - `people/{nudger}/nudges/{taskId}` (`NudgeState`): written by the callable only; the nudger
 *   reads it to show "You can nudge again tomorrow".
 */
import { taskAccess, taskPermissions } from './members';
import { localDayKey } from './notifications';
import type { PersonId, ProjectId, Role, TaskId } from './types';

export interface NudgeRequest {
  projectId: ProjectId;
  taskId: TaskId;
}

export interface NudgeResult {
  ok: true;
  /** Assignees who got the Inbox row (and a push when their Reminders switch is on). */
  nudgedIds: PersonId[];
  /** Assignees not on Karyavali yet: the app offers the WhatsApp message for them instead. */
  notOnAppIds: PersonId[];
}

/** `failed-precondition` / `not-found` / `permission-denied` details.code of `nudgeTask`. */
export const NUDGE_ERROR_CODES = [
  'not_found',
  'cannot_nudge',
  'linked_task',
  'not_open',
  'project_archived',
  'no_assignees',
  'not_on_app',
  'already_nudged',
] as const;
export type NudgeErrorCode = (typeof NUDGE_ERROR_CODES)[number];

/** people/{pid}/nudges/{taskId}: this person's last nudge of that task. Server-written. */
export interface NudgeState<TS = unknown> {
  projectId: ProjectId;
  taskId: TaskId;
  at: TS;
  /** `YYYY-MM-DD` of `at` in `timeZone`. */
  dayKey: string;
  /** The nudger's time zone when they nudged (prefs.timeZone). */
  timeZone: string;
  recipientIds: PersonId[];
}

export type NudgeTask = {
  kind?: string | null;
  assigneeIds: readonly PersonId[];
  responsibleIds?: readonly PersonId[] | null;
  completion?: { doneBy?: Record<string, unknown> | null } | null;
  statusCategory?: string | null;
  archived?: boolean | null;
  deletedAt?: unknown;
  movedTo?: unknown;
};

/**
 * Who a nudge is for: the task's assignees except the caller and anyone who has already marked
 * their part done (Everyone completes). Dormant people are filtered by the caller.
 */
export function nudgeTargets(task: NudgeTask, callerId: PersonId): PersonId[] {
  const done = task.completion?.doneBy ?? {};
  return [...new Set(task.assigneeIds)].filter((id) => id && id !== callerId && !(id in done));
}

/**
 * May `callerId` nudge this task? Whoever can change its Status (ux-spec 12.1; the app's T3
 * `taskRights().changeStatus`): their project role is Owner or Member (firestore.rules
 * `canEdit(projectId)`), or they are one of its assignees whatever their role, members of the
 * project or not (`isTaskPerson()`). Unassigned Viewers, people who are only responsible, and
 * strangers can't. `role` is the caller's `projects/{p}/members/{caller}.role` (null if none:
 * a task-only assignee has no members doc).
 */
export function canNudge(
  task: Pick<NudgeTask, 'assigneeIds' | 'responsibleIds'>,
  callerId: PersonId,
  role: Role | null | undefined,
): boolean {
  return taskPermissions(taskAccess(role, task, callerId)).changeStatus;
}

/**
 * Why `callerId` can't nudge this task (null = they can, if `nudgeTargets` is not empty):
 * only someone who can change its Status, only an open (not done), live, unarchived task of its own project.
 */
export function nudgeBlocker(
  task: NudgeTask | null,
  callerId: PersonId,
  role: Role | null | undefined,
): Exclude<NudgeErrorCode, 'project_archived' | 'not_on_app' | 'already_nudged'> | null {
  if (!task) return 'not_found';
  if (task.deletedAt != null || task.movedTo != null) return 'not_found';
  if (task.kind === 'mirror') return 'linked_task';
  if (!canNudge(task, callerId, role)) return 'cannot_nudge';
  if (task.statusCategory === 'done' || task.archived === true) return 'not_open';
  if (nudgeTargets(task, callerId).length === 0) return 'no_assignees';
  return null;
}

/** Did this nudge happen on the same local day as `nowMs` (its own time zone)? */
export function nudgedToday(
  state: Pick<NudgeState, 'dayKey' | 'timeZone'> | null | undefined,
  nowMs: number,
): boolean {
  if (!state || typeof state.dayKey !== 'string') return false;
  return localDayKey(nowMs, state.timeZone) === state.dayKey;
}

/**
 * Deterministic key of one person's nudge of a task on one day (Inbox row ids: retries never
 * send twice, and two people who each nudge the same task the same day both reach the assignee).
 */
export function nudgeEventKey(taskId: TaskId, nudgerId: PersonId, dayKey: string): string {
  return `nudge_${taskId}_${nudgerId}_${dayKey}`;
}
