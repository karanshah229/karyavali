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
  /** KD-49: 'tasks' when written by a nudge of several tasks ("Nudge everyone"); absent = T3 Nudge. */
  via?: 'task' | 'tasks';
}

export type NudgeTask = {
  kind?: string | null;
  assigneeIds: readonly PersonId[];
  responsibleIds?: readonly PersonId[] | null;
  /** People assigned to a task above it (KD-77). */
  inheritedIds?: readonly PersonId[] | null;
  completion?: { doneBy?: Record<string, unknown> | null } | null;
  statusCategory?: string | null;
  archived?: boolean | null;
  deletedAt?: unknown;
  movedTo?: unknown;
  /**
   * KD-91: it waits for this person's approval (`waitingApprover`). Nobody has work left on it, so
   * a nudge goes to them.
   */
  waitingFor?: PersonId | null;
};

/**
 * Who a nudge is for: the task's assignees except the caller and anyone who has already marked
 * their part done (Everyone completes); the approver of a task that waits for them. Dormant people are filtered by the caller.
 */
export function nudgeTargets(task: NudgeTask, callerId: PersonId): PersonId[] {
  if (task.waitingFor) return task.waitingFor === callerId ? [] : [task.waitingFor];
  const done = task.completion?.doneBy ?? {};
  return [...new Set(task.assigneeIds)].filter((id) => id && id !== callerId && !(id in done));
}

/**
 * May `callerId` nudge this task? Whoever can change its Status (ux-spec 12.1; the app's T3
 * `taskRights().changeStatus`): their project role is Owner or Member (firestore.rules
 * `canEdit(projectId)`), or they are assigned to it or to a task above it whatever their role,
 * members of the project or not (`isTaskPerson()`). Unassigned Viewers, people who are only responsible, and
 * strangers can't. `role` is the caller's `projects/{p}/members/{caller}.role` (null if none:
 * a task-only assignee has no members doc).
 */
export function canNudge(
  task: Pick<NudgeTask, 'assigneeIds' | 'responsibleIds' | 'inheritedIds'>,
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

// ---------------------------------------------------------------- KD-49 nudge several tasks

/**
 * KD-49 "Nudge everyone" (J3 ⋯) is built on a core that nudges a list of tasks of one project at
 * once (KD-61's Nudge of selected tasks uses it too): each task goes through the KD-39
 * checks (`nudgeBlocker`: the caller can change its Status, it is open, live, unarchived, not a
 * Linked task, someone left to nudge) and is skipped when the caller already nudged it today; each
 * person reached gets ONE Inbox row and ONE push for all their tasks ("{actor} nudged you about
 * {n} tasks in {project}"), and every task covered counts as nudged today
 * (`people/{nudger}/nudges/{taskId}`), so T3's item dims "Nudged today".
 *
 * "Nudge everyone" = every qualifying open task of the project, for Owners and Members only
 * (`canNudgeProject`), once per project per day per person who nudges, in their time zone.
 *
 * Who writes what:
 * - `people/{nudger}/projectNudges/{projectId}` (`ProjectNudgeState`): written by the
 *   `nudgeProject` callable only; the nudger reads it to dim the J3 item until tomorrow.
 */

/**
 * Roles that may "Nudge everyone" in a project (owner's default, KD-49: Owners and Members, not
 * Viewers, not task-only assignees). The one place to change who can.
 */
export const PROJECT_NUDGE_ROLES: readonly Role[] = ['owner', 'member'];

export function canNudgeProject(role: Role | null | undefined): boolean {
  return !!role && PROJECT_NUDGE_ROLES.includes(role);
}

export interface ProjectNudgeRequest {
  projectId: ProjectId;
}

export interface ProjectNudgeResult {
  ok: true;
  /** People who got the Inbox row (and a push when their Reminders switch is on). */
  nudgedIds: PersonId[];
  /** Tasks the nudge covered (each now counts as nudged today). */
  taskCount: number;
  /** People not on Karyavali yet, with their open tasks: the app offers WhatsApp for them. */
  notOnApp: { personId: PersonId; taskIds: TaskId[] }[];
}

/** details.code of `nudgeProject` errors. */
export const PROJECT_NUDGE_ERROR_CODES = [
  'not_found',
  'cannot_nudge',
  'project_archived',
  'no_tasks',
  'not_on_app',
  'already_nudged',
] as const;
export type ProjectNudgeErrorCode = (typeof PROJECT_NUDGE_ERROR_CODES)[number];

/** people/{pid}/projectNudges/{projectId}: this person's last "Nudge everyone". Server-written. */
export interface ProjectNudgeState<TS = unknown> {
  projectId: ProjectId;
  at: TS;
  /** `YYYY-MM-DD` of `at` in `timeZone`. */
  dayKey: string;
  timeZone: string;
  recipientIds: PersonId[];
  taskCount: number;
}

export type PlannedNudgeTask = NudgeTask & { id: TaskId };

export interface NudgeTasksPlanInput<T extends PlannedNudgeTask> {
  tasks: readonly T[];
  callerId: PersonId;
  /** The caller's project role (null: not a member; assignees may still nudge their tasks). */
  role: Role | null | undefined;
  /** On Karyavali (people/{pid}.state == 'active'). Unknown people count as not on it. */
  isOnApp(personId: PersonId): boolean;
  /** Tasks the caller already nudged today: left out. */
  nudgedTodayTaskIds?: ReadonlySet<TaskId> | null;
  /** Server: may this person see the task (assignees always can). Default: yes. */
  canSee?(personId: PersonId, task: T): boolean;
}

export interface NudgeTasksPlan<T extends PlannedNudgeTask> {
  /** Tasks with at least one person on Karyavali to nudge, in input order. */
  tasks: { task: T; recipientIds: PersonId[] }[];
  /** Person on Karyavali → the tasks they are nudged about (input order). */
  recipients: Map<PersonId, T[]>;
  /** Person not on Karyavali yet → their open tasks (WhatsApp instead). */
  notOnApp: Map<PersonId, T[]>;
}

/**
 * Which tasks and people a nudge of several tasks reaches (shared by the J3 dialog and the
 * server). Each task must pass `nudgeBlocker` for the caller and not be nudged by them today;
 * its targets (`nudgeTargets`: assignees other than the caller who have not done their part) are
 * split into people on Karyavali (one Inbox row and push each, for all their tasks) and people
 * not on it yet (WhatsApp).
 */
export function nudgeTasksPlan<T extends PlannedNudgeTask>(
  input: NudgeTasksPlanInput<T>,
): NudgeTasksPlan<T> {
  const plan: NudgeTasksPlan<T> = { tasks: [], recipients: new Map(), notOnApp: new Map() };
  const add = (map: Map<PersonId, T[]>, id: PersonId, task: T) =>
    map.set(id, [...(map.get(id) ?? []), task]);
  const seen = new Set<TaskId>();
  for (const task of input.tasks) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    if (input.nudgedTodayTaskIds?.has(task.id)) continue;
    if (nudgeBlocker(task, input.callerId, input.role) !== null) continue;
    const onApp: PersonId[] = [];
    for (const id of nudgeTargets(task, input.callerId)) {
      if (input.canSee && !input.canSee(id, task)) continue;
      if (input.isOnApp(id)) onApp.push(id);
      else add(plan.notOnApp, id, task);
    }
    if (onApp.length === 0) continue;
    plan.tasks.push({ task, recipientIds: onApp });
    for (const id of onApp) add(plan.recipients, id, task);
  }
  return plan;
}

/**
 * Why "Nudge everyone" can't run (null = it can): only Owners and Members (`canNudgeProject`),
 * an unarchived project, not twice the same day, and someone to nudge (people not on Karyavali
 * count: the app then offers WhatsApp only).
 */
export function projectNudgeBlocker(args: {
  role: Role | null | undefined;
  projectArchived: boolean;
  plan: Pick<NudgeTasksPlan<PlannedNudgeTask>, 'recipients' | 'notOnApp'>;
  state: Pick<ProjectNudgeState, 'dayKey' | 'timeZone'> | null | undefined;
  nowMs: number;
}): Exclude<ProjectNudgeErrorCode, 'not_found' | 'not_on_app'> | null {
  if (!canNudgeProject(args.role)) return 'cannot_nudge';
  if (args.projectArchived) return 'project_archived';
  if (nudgedToday(args.state, args.nowMs)) return 'already_nudged';
  if (args.plan.recipients.size === 0 && args.plan.notOnApp.size === 0) return 'no_tasks';
  return null;
}

/**
 * Inbox row id of one person's "Nudge everyone" of a project on one day (each recipient's row
 * lives in their own Inbox, so this is unique per recipient; retries never resend).
 */
export function tasksNudgeEventKey(
  projectId: ProjectId,
  nudgerId: PersonId,
  dayKey: string,
): string {
  return `nudgetasks_${projectId}_${nudgerId}_${dayKey}`;
}

// ---------------------------------------------------------------- KD-61 nudge selected tasks

/**
 * KD-61 bulk Nudge (KD-48 RFC, action 12): the ticked tasks of any number of projects in one call,
 * without a limit. The right is checked per task, as for T3's Nudge; tasks that don't qualify or
 * were nudged by the caller today are left out. Each person gets ONE Inbox row and ONE push for all
 * their tasks. The once-per-project limit of "Nudge everyone" neither applies nor is used up.
 */
export interface NudgeTasksRequest {
  tasks: NudgeRequest[];
}

export interface NudgeTasksResult {
  ok: true;
  /** People who got the Inbox row (and a push when their Reminders switch is on). */
  nudgedIds: PersonId[];
  /** Tasks the nudge covered; 0 when none of them had anyone left to nudge. */
  taskCount: number;
  /** People not on Karyavali yet, with their tasks: the app offers WhatsApp for them. */
  notOnApp: { personId: PersonId; tasks: NudgeRequest[] }[];
}

/**
 * Inbox row id of one nudge of selected tasks. `selection` identifies the tasks it covered: a
 * person may send several a day, about other tasks each time, and each needs its own row.
 */
export function selectedNudgeEventKey(
  nudgerId: PersonId,
  dayKey: string,
  selection: string,
): string {
  return `nudgeselected_${nudgerId}_${dayKey}_${selection}`;
}
