/**
 * Bulk actions on tasks (KD-48, .ai/rfcs/KD-48-bulk-actions.md): Change Status, Complete, Reopen
 * (slice 2), Archive, Unarchive, Delete and Restore (slice 3), Assign, Unassign and Unassign me
 * (slice 4), Due date, Priority and Tags (slice 5). Pins are your own and need no bulk change.
 *
 * - `planBulk` says what an action does to each selected task: changed, already so, or skipped
 *   with a reason. The bar, the sheets and the write all use it.
 * - `bulkPatch` is the write for one task: the same patch as the single action, plus `bulkId`.
 * - The app writes `people/{pid}/bulkChanges/{bulkId}` first, then the tasks in groups of
 *   `BULK_BATCH`. onTaskWrite stores each task's notifications as a part of that record; when all
 *   expected parts are in, each person gets one Inbox row and at most one push.
 */
import {
  decidingApprover,
  isWaitingForApproval,
  waitingApprover,
  mayFinish,
  type ProjectForApprover,
} from './approver';
import { setAssignees, uncompleteTask, unassignMe } from './assignment';
import { RULE_LIMITS } from './automation';
import {
  completeTask,
  editTask,
  moveTask,
  reopenTask,
  restoreTask,
  serverTimeOr,
  setTaskArchived,
  softDeleteTask,
  type ServerTimeMarker,
} from './contracts';
import type { Patch } from './contracts';
import { addDays, dateOnlyInstantMs, dueDateOf, parseHm, parseYmd, ymdKey } from './dates';
import { withoutTheirSubtasks } from './bulkJobs';
import { taskAccess, taskPermissions } from './members';
import { isTaskComplete } from './completion';
import { mirrorPlacementAllowed, placeMirror } from './mirrors';
import { nudgeBlocker, nudgeTargets } from './nudge';
import { lacksPhoto, mayMoveOut } from './photos';
import { isBlocked } from './relations';
import type {
  Column,
  PersonId,
  Priority,
  ProjectId,
  Role,
  Task,
  TaskId,
  TimestampLike,
} from './types';
import { ContractError, LIMITS, sortColumns } from './validation';

export const BULK_ACTIONS = [
  'status',
  'complete',
  'reopen',
  'archive',
  'unarchive',
  'delete',
  /** Deleted tasks only; out of the archive is `unarchive`. */
  'restore',
  'assign',
  'unassign',
  'unassign_me',
  'due',
  'priority',
  'tags',
] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Tasks per Firestore batch (rules allow 1,000 expressions a batch; 100 is the size tested). */
export const BULK_BATCH = 100;
/** Selections larger than this show "Saving 300 of 1,240 tasks". */
export const BULK_PROGRESS_FROM = 100;
/** People on one task, as in the People picker and in project rules. */
export const BULK_MAX_ASSIGNEES = RULE_LIMITS.maxAssignees;
/** With no new part for this long, what has arrived is sent. */
export const BULK_IDLE_MS = 15 * 60_000;
/** Records are deleted after this long. */
export const BULK_KEEP_MS = 7 * 24 * 60 * 60_000;
export const BULK_ID_MAX = 100;
/** Tasks per page of an Inbox row's list (a document holds at most 1 MiB). */
export const BULK_LIST_PAGE = 300;

/** people/{pid}/bulkChanges/{bulkId}. The app creates it and may only lower `expected`. */
export interface BulkChange<TS = unknown> {
  action: BulkAction;
  /** Tasks this change writes, over all groups. */
  expected: number;
  /** Set to `sent` by the server once every expected part is sent. */
  state: 'open' | 'sent';
  createdAt: TS;
  updatedAt: TS;
  // Server-written.
  /** Time of the newest part already sent. */
  sentThrough?: TS | null;
  /** How many times parts were sent (2 when the connection was lost half way). */
  round?: number;
  /** Parts sent so far. */
  sentCount?: number;
  /** Someone is sending until this time (ms); a later one takes over if that failed. */
  leaseUntilMs?: number;
}

/** One task in the list behind a "many tasks" Inbox row (people/{pid}/inbox/{id}/taskPages/{n}). */
export interface BulkListTask {
  projectId: ProjectId;
  taskId: TaskId;
  title: string;
  shortId: string | null;
  projectName: string | null;
  /** KD-62, tasks a job could not do: why. */
  code?: string;
}
export interface BulkListPage {
  index: number;
  tasks: BulkListTask[];
}

export function buildBulkChange<TS = ServerTimeMarker>(
  input: { action: BulkAction; expected: number },
  now?: TS,
): BulkChange<TS> {
  if (!BULK_ACTIONS.includes(input.action)) throw new ContractError('invalid', 'action');
  if (!Number.isInteger(input.expected) || input.expected < 1)
    throw new ContractError('invalid', 'expected');
  const t = serverTimeOr(now);
  return {
    action: input.action,
    expected: input.expected,
    state: 'open',
    createdAt: t,
    updatedAt: t,
  };
}

// ---------------------------------------------------------------- what will change

type TaskForBulk<TS = unknown> = Pick<
  Task<TS>,
  | 'kind'
  | 'columnId'
  | 'statusCategory'
  | 'completion'
  | 'assigneeIds'
  | 'responsibleIds'
  | 'inheritedIds'
  | 'creatorId'
  | 'archived'
  | 'deletedAt'
  | 'parentId'
  | 'ancestorIds'
  | 'openBlockerCount'
  | 'openBlockerIds'
  | 'linkState'
  | 'snapshot'
  | 'dueAt'
  | 'dueHasTime'
  | 'dueDate'
  | 'priority'
  | 'tagIds'
  | 'recurrence'
  | 'approver'
  | 'needsPhoto'
>;

export interface BulkItem<TS = unknown> {
  task: TaskForBulk<TS> & { id: TaskId; projectId: ProjectId };
  /** The viewer's role in the task's project (null: not a member). */
  role: Role | null;
  /** null: this phone doesn't know the project (yet). */
  project: ({ columns: Column[]; archived?: boolean } & ProjectForApprover) | null;
}

export type BulkSkipReason =
  | 'view_only'
  | 'archived'
  | 'linked_task'
  | 'project_archived'
  /** Everyone has to complete it and the viewer isn't one of them. */
  | 'not_your_part'
  /** Assign: more than `BULK_MAX_ASSIGNEES` people would be on it. */
  | 'too_many_people'
  /** Moving the due date by days: it has none. */
  | 'no_due_date'
  /** Tags: more than `LIMITS.maxTagsPerTask` would be on it. */
  | 'too_many_tags'
  /** Removing the due date would stop the repeat, which is for Owners and Members (KD-77). */
  | 'repeats'
  /** Move to another project: an assignee edits the task, but it stays in its project (KD-77). */
  | 'members_only'
  /** Move to another project: only its approver or the project's Owner (KD-94). */
  | 'needs_approver'
  /** Complete, or a Status that counts as done: it needs a photo, which is added one by one (KD-91). */
  | 'needs_photo'
  /** Move to another project: it needs a photo, so only its creator or the Owner (KD-91). */
  | 'photo_owner'
  /** Nudge (KD-61): it is done, no one else is left to finish it, or you nudged about it today. */
  | 'done'
  | 'nobody_to_nudge'
  | 'nudged_today';
/** The order the reasons are listed in. */
export const BULK_SKIP_REASONS: readonly BulkSkipReason[] = [
  'view_only',
  'archived',
  'linked_task',
  'project_archived',
  'not_your_part',
  'too_many_people',
  'no_due_date',
  'too_many_tags',
  'repeats',
  'members_only',
  'needs_approver',
  'needs_photo',
  'photo_owner',
  'done',
  'nobody_to_nudge',
  'nudged_today',
];

export interface BulkPlan<I> {
  change: I[];
  /** Already as asked (in that Status, done, your part done, archived…): nothing to write. */
  same: I[];
  /**
   * Delete: subtasks of a task in `change`. They go with it, and only so do they come back with
   * it: deleted by themselves they would stay deleted when their parent is restored.
   */
  withParent: I[];
  skipped: { item: I; reason: BulkSkipReason }[];
  /** Tasks to ask about first, as for one task (ux-spec 12.8): Blocked ones this completes… */
  blocked: I[];
  /** …and ones others still have to do their part of ("Complete for everyone?"). */
  forEveryone: I[];
  /** KD-94: tasks this sends to their approver instead of completing them. */
  forApproval: I[];
  /** Due date removed from a repeating task: it stops repeating, as for one task (12A.14). */
  stopsRepeat: I[];
}

/** What Due date does. Times are in the phone's time zone, as in the date sheet. */
export type DueChange =
  | { kind: 'clear' }
  /** `day` 'YYYY-MM-DD'. Without a `time` ('HH:mm') a task that has a time keeps it. */
  | { kind: 'day'; day: string; time?: string | null }
  /** By whole days, later or (negative) earlier; each task keeps its own time. */
  | { kind: 'move'; days: number };

/** What Tags does: other tags stay. */
export interface TagChange {
  add: readonly string[];
  remove: readonly string[];
}

/** The new values for `due`, `priority` and `tags`. Absent: not picked yet. */
export interface BulkFields {
  due?: DueChange;
  priority?: Priority | null;
  tags?: TagChange;
}

const uniqueAssignees = (t: Pick<TaskForBulk, 'assigneeIds'>) => [...new Set(t.assigneeIds)];
const needsEveryone = (t: Pick<TaskForBulk, 'assigneeIds' | 'completion'>) =>
  t.completion.mode === 'all' && uniqueAssignees(t).length >= 2;
const doneSet = (t: Pick<TaskForBulk, 'completion'>) =>
  new Set(Object.keys(t.completion.doneBy ?? {}));

const msOf = (v: unknown): number | null =>
  typeof v === 'number'
    ? v
    : typeof (v as TimestampLike | null | undefined)?.toMillis === 'function'
      ? (v as TimestampLike).toMillis()
      : null;

export interface DueValue {
  atMs: number | null;
  hasTime: boolean;
  /** The floating day of a date without a time. */
  day: string | null;
}
const NO_DUE: DueValue = { atMs: null, hasTime: false, day: null };

/**
 * The due date a task gets, or null when there is none to move. Uses the device's own time zone:
 * 9:00 stays 9:00 across a change to or from summer time.
 */
export function dueAfter(
  task: Pick<Task<unknown>, 'dueAt' | 'dueHasTime' | 'dueDate'>,
  change: DueChange,
): DueValue | null {
  if (change.kind === 'clear') return NO_DUE;
  const atMs = msOf(task.dueAt);
  const timed = atMs !== null && task.dueHasTime === true;
  if (change.kind === 'move') {
    if (atMs === null) return null;
    if (timed) {
      const at = new Date(atMs);
      at.setDate(at.getDate() + change.days);
      return { atMs: at.getTime(), hasTime: true, day: null };
    }
    const from = parseYmd(dueDateOf({ ...task, dueAt: atMs, dueHasTime: false }));
    if (!from) return null;
    const day = ymdKey(addDays(from, change.days));
    return { atMs: dateOnlyInstantMs(day), hasTime: false, day };
  }
  const to = parseYmd(change.day);
  if (!to) throw new ContractError('invalid', 'dueDate');
  if (change.time != null) {
    const time = parseHm(change.time);
    if (!time) throw new ContractError('invalid', 'dueAt');
    const at = new Date(to.year, to.month - 1, to.day, time[0], time[1]);
    return { atMs: at.getTime(), hasTime: true, day: null };
  }
  if (timed) {
    const at = new Date(atMs);
    at.setFullYear(to.year, to.month - 1, to.day);
    return { atMs: at.getTime(), hasTime: true, day: null };
  }
  return { atMs: dateOnlyInstantMs(to), hasTime: false, day: change.day };
}

function sameDue(task: TaskForBulk, change: DueChange): boolean {
  const next = dueAfter(task, change);
  if (!next) return false;
  const atMs = msOf(task.dueAt);
  if (next.atMs === null || atMs === null) return next.atMs === atMs;
  const hasTime = task.dueHasTime === true;
  if (next.hasTime !== hasTime) return false;
  return hasTime ? next.atMs === atMs : next.day === dueDateOf({ ...task, dueAt: atMs });
}

/** The tags a task has after `change`, in its own order, new ones last. */
export function tagsAfter(tagIds: readonly string[], change: TagChange): string[] {
  const kept = tagIds.filter((id) => !change.remove.includes(id));
  return [...new Set([...kept, ...change.add])];
}

const isLifecycle = (action: BulkAction) =>
  action === 'archive' || action === 'unarchive' || action === 'delete' || action === 'restore';

const isAboutPeople = (action: BulkAction) =>
  action === 'assign' || action === 'unassign' || action === 'unassign_me';

const isField = (action: BulkAction) =>
  action === 'due' || action === 'priority' || action === 'tags';

/**
 * Already as `action` would make it (Change Status and Complete have their own checks).
 * `personIds` empty or a field absent: not picked yet.
 */
function alreadySo(
  action: BulkAction,
  task: TaskForBulk,
  pid: PersonId,
  personIds: readonly PersonId[],
  fields: BulkFields,
): boolean {
  if (action === 'due') return !!fields.due && sameDue(task, fields.due);
  if (action === 'priority')
    return fields.priority !== undefined && (task.priority ?? null) === fields.priority;
  if (action === 'tags') {
    const has = task.tagIds ?? [];
    return (
      !!fields.tags &&
      fields.tags.add.every((id) => has.includes(id)) &&
      !fields.tags.remove.some((id) => has.includes(id))
    );
  }
  const on = (id: PersonId) => task.assigneeIds.includes(id);
  if (action === 'assign') return personIds.length > 0 && personIds.every(on);
  if (action === 'unassign')
    return personIds.length > 0 ? !personIds.some(on) : task.assigneeIds.length === 0;
  if (action === 'unassign_me') return !on(pid);
  const deleted = task.deletedAt != null;
  if (action === 'archive') return task.archived;
  if (action === 'unarchive') return !task.archived;
  if (action === 'delete') return deleted;
  return action === 'restore' && !deleted;
}

/** Is a task above this one (its parent, or higher) in `ids`? */
const isBelow = (task: Pick<TaskForBulk, 'parentId' | 'ancestorIds'>, ids: ReadonlySet<TaskId>) =>
  (task.parentId != null && ids.has(task.parentId)) ||
  (task.ancestorIds ?? []).some((id) => ids.has(id));

function idsByProject(tasks: readonly { id: TaskId; projectId: ProjectId }[]) {
  const ids = new Map<ProjectId, Set<TaskId>>();
  for (const t of tasks) ids.set(t.projectId, (ids.get(t.projectId) ?? new Set()).add(t.id));
  return ids;
}
const NO_IDS: ReadonlySet<TaskId> = new Set();

/** How many of `tasks` are deleted along with their parents in `deleted`. */
export function countSubtasksOf(
  deleted: readonly { id: TaskId; projectId: ProjectId }[],
  tasks: readonly (Pick<TaskForBulk, 'parentId' | 'ancestorIds'> & {
    id: TaskId;
    projectId: ProjectId;
  })[],
): number {
  const ids = idsByProject(deleted);
  return tasks.filter((t) => {
    const here = ids.get(t.projectId) ?? NO_IDS;
    return !here.has(t.id) && isBelow(t, here);
  }).length;
}

const isDoneColumn = (item: BulkItem, columnId: string | null) =>
  item.project?.columns.find((c) => c.id === columnId)?.category === 'done';

/** KD-94: moving it to `columnId` asks its approver, who is someone else. */
const asksApprover = (item: BulkItem, columnId: string, pid: PersonId) =>
  item.task.kind !== 'mirror' &&
  item.task.statusCategory !== 'done' &&
  isDoneColumn(item, columnId) &&
  !mayFinish(item.task, item.project, pid);

/** KD-94: everyone has finished their part and `pid` is the one who approves it. */
const approvesNow = (item: BulkItem, pid: PersonId) =>
  isWaitingForApproval(item.task, item.project) && mayFinish(item.task, item.project, pid);

function skipReason(
  item: BulkItem,
  action: BulkAction,
  pid: PersonId,
  columnId: string | null,
  personIds: readonly PersonId[],
  fields: BulkFields,
): BulkSkipReason | null {
  const { task, role, project } = item;
  if (!project) return 'view_only';
  const access = taskPermissions(taskAccess(role, task, pid));
  const mirror = task.kind === 'mirror';
  // A Linked task has no people of its own: only Owners and Members place it.
  if (mirror ? !access.full : !access.changeStatus) return 'view_only';
  // As for one task: Owners and Members; a deleted task of an archived project comes back.
  if (action === 'restore') return access.full ? null : 'view_only';
  if (project.archived) return 'project_archived';
  // Archived tasks are read-only, but can be deleted. Linked tasks: their place here, not the original.
  if (isLifecycle(action)) return null;
  if (task.archived) return 'archived';
  if (mirror) {
    if (action !== 'status') return 'linked_task';
    if (columnId !== null && !mirrorPlacementAllowed(project.columns, task, columnId))
      return 'linked_task';
    return null;
  }
  if (action === 'assign' && new Set([...task.assigneeIds, ...personIds]).size > BULK_MAX_ASSIGNEES)
    return 'too_many_people';
  if (action === 'due' && fields.due && !dueAfter(task, fields.due)) return 'no_due_date';
  if (action === 'due' && fields.due?.kind === 'clear' && task.recurrence && !access.full)
    return 'repeats';
  if (
    action === 'tags' &&
    fields.tags?.add.length &&
    tagsAfter(task.tagIds ?? [], fields.tags).length > LIMITS.maxTagsPerTask
  )
    return 'too_many_tags';
  if (
    (action === 'complete' || (action === 'status' && isDoneColumn(item, columnId))) &&
    lacksPhoto(task, project)
  )
    return 'needs_photo';
  if (
    (action === 'complete' || (columnId !== null && asksApprover(item, columnId, pid))) &&
    task.statusCategory !== 'done' &&
    needsEveryone(task) &&
    !task.assigneeIds.includes(pid) &&
    !approvesNow(item, pid)
  )
    return 'not_your_part';
  return null;
}

/**
 * What `action` does to each selected task. For `status`, `columnId` is the chosen Status, or null
 * before one is picked (then every task the viewer may move counts as a change); `personIds` for
 * `assign` and `unassign`, and `fields` for `due`, `priority` and `tags`, likewise.
 */
export function planBulk<I extends BulkItem>(
  action: BulkAction,
  items: readonly I[],
  opts: {
    pid: PersonId;
    columnId?: string | null;
    personIds?: readonly PersonId[];
    fields?: BulkFields;
  },
): BulkPlan<I> {
  const plan: BulkPlan<I> = {
    change: [],
    same: [],
    withParent: [],
    skipped: [],
    blocked: [],
    forEveryone: [],
    forApproval: [],
    stopsRepeat: [],
  };
  const columnId = opts.columnId ?? null;
  const personIds = opts.personIds ?? [];
  const fields = opts.fields ?? {};
  for (const item of items) {
    const { task, project } = item;
    // Already in the chosen Status: nothing to do and nothing to explain.
    if (action === 'status' && columnId !== null && task.columnId === columnId) {
      plan.same.push(item);
      continue;
    }
    if (alreadySo(action, task, opts.pid, personIds, fields)) {
      plan.same.push(item);
      continue;
    }
    const reason = skipReason(item, action, opts.pid, columnId, personIds, fields);
    if (reason) {
      plan.skipped.push({ item, reason });
      continue;
    }
    if (isLifecycle(action) || isAboutPeople(action) || isField(action)) {
      plan.change.push(item);
      if (action === 'due' && fields.due?.kind === 'clear' && task.recurrence)
        plan.stopsRepeat.push(item);
      continue;
    }
    const isDone = task.statusCategory === 'done';
    const everyone = needsEveryone(task);
    const done = doneSet(task);
    const approves = !isDone && approvesNow(item, opts.pid);
    const asks =
      !isDone &&
      task.kind !== 'mirror' &&
      !mayFinish(task, project, opts.pid) &&
      (action === 'complete' || (action === 'status' && isDoneColumn(item, columnId)));
    // My part is done, or (KD-94) it waits for its approver already.
    const mine =
      (everyone && done.has(opts.pid)) ||
      (asks && (done.has(opts.pid) || isWaitingForApproval(task, project)));
    const nothingToDo =
      action === 'complete' ? isDone || (mine && !approves) : action === 'reopen' && !isDone;
    if (nothingToDo || (asks && mine)) {
      plan.same.push(item);
      continue;
    }
    plan.change.push(item);
    if (isDone || task.kind === 'mirror') continue;
    const others = uniqueAssignees(task).filter((id) => id !== opts.pid && !done.has(id));
    if (asks) {
      if (
        isTaskComplete(
          { ...task.completion, doneBy: { ...task.completion.doneBy, [opts.pid]: 0 } },
          task.assigneeIds,
        )
      )
        plan.forApproval.push(item);
      if (isBlocked(task)) plan.blocked.push(item);
      continue;
    }
    const toDone =
      action === 'complete'
        ? !everyone || others.length === 0
        : project?.columns.find((c) => c.id === columnId)?.category === 'done';
    if (toDone && isBlocked(task)) plan.blocked.push(item);
    if (toDone && action === 'status' && everyone && others.length > 0) plan.forEveryone.push(item);
  }
  if (action === 'delete') {
    const ids = idsByProject(plan.change.map((i) => i.task));
    const below = (i: I) => isBelow(i.task, ids.get(i.task.projectId) ?? NO_IDS);
    plan.withParent = plan.change.filter(below);
    plan.change = plan.change.filter((i) => !below(i));
  }
  return plan;
}

/**
 * Move to another project (KD-62): for Owners and Members of its project, and not for archived or
 * Linked tasks. A subtask goes with its parent (`withParent`). The server does it (bulkJobs.ts) and
 * checks each task again.
 */
export function planBulkMove<I extends BulkItem>(
  items: readonly I[],
  opts: { pid: PersonId },
): BulkPlan<I> {
  // Only Owners and Members: an assignee may edit the task, not take it out of the project (KD-77).
  const may = (i: I) => taskPermissions(taskAccess(i.role, i.task, opts.pid));
  // KD-94: someone else could finish it in a project of their own.
  const mayTake = (i: I) => mayMoveOut(i.task, i.project, opts.pid);
  const plan = planBulk(
    'priority',
    items.filter((i) => may(i).full && mayTake(i)),
    opts,
  );
  for (const item of items)
    if (!may(item).full)
      plan.skipped.push({ item, reason: may(item).edit ? 'members_only' : 'view_only' });
    else if (!mayTake(item))
      plan.skipped.push({
        item,
        reason: decidingApprover(item.task, item.project) ? 'needs_approver' : 'photo_owner',
      });
  const { below } = withoutTheirSubtasks(plan.change.map((i) => i.task));
  const goAlong = new Set(below.map((t) => t.id));
  return {
    ...plan,
    change: plan.change.filter((i) => !goAlong.has(i.task.id)),
    withParent: plan.change.filter((i) => goAlong.has(i.task.id)),
  };
}

// ---------------------------------------------------------------- Copy, show elsewhere (KD-63)

/**
 * What Make a copy or Show in another project does to each selected task, as from its own page:
 * seeing a task is enough. The server checks again (functions/src/jobs). With `together` (copies
 * that take their subtasks along) a subtask of another selected task goes with it.
 */
export function planBulkAdd<I extends BulkItem>(
  action: 'copy' | 'link',
  items: readonly I[],
  opts: { pid: PersonId; together?: boolean },
): BulkPlan<I> {
  // Nothing is asked of the task itself, so every other part of the plan stays empty.
  const plan = planBulk('priority', [], opts) as BulkPlan<I>;
  for (const item of items) {
    const reason = addSkipReason(item, action, opts.pid);
    if (reason) plan.skipped.push({ item, reason });
    else plan.change.push(item);
  }
  if (!opts.together) return plan;
  const { below } = withoutTheirSubtasks(plan.change.map((i) => i.task));
  const goAlong = new Set(below.map((t) => t.id));
  return {
    ...plan,
    change: plan.change.filter((i) => !goAlong.has(i.task.id)),
    withParent: plan.change.filter((i) => goAlong.has(i.task.id)),
  };
}

function addSkipReason(
  { task, role, project }: BulkItem,
  action: 'copy' | 'link',
  pid: PersonId,
): BulkSkipReason | null {
  if (task.kind === 'mirror') return 'linked_task';
  if (project?.archived) return 'project_archived';
  if (task.archived) return 'archived';
  // Seen only through a task above it (KD-77): the Linked task would stop at once.
  const direct =
    role !== null || task.assigneeIds.includes(pid) || (task.responsibleIds ?? []).includes(pid);
  return action === 'link' && !direct ? 'view_only' : null;
}

// ---------------------------------------------------------------- Export (KD-64)

/** What Export puts in the file: every selected task but Linked tasks, archived ones too. */
export function planBulkExport<I extends BulkItem>(
  items: readonly I[],
  opts: { pid: PersonId },
): BulkPlan<I> {
  const plan = planBulk('priority', [], opts) as BulkPlan<I>;
  for (const item of items)
    if (item.task.kind === 'mirror') plan.skipped.push({ item, reason: 'linked_task' });
    else plan.change.push(item);
  return plan;
}

// ---------------------------------------------------------------- Nudge (KD-61)

export interface BulkNudgePlan<I> extends BulkPlan<I> {
  /** Person on Karyavali → the tasks they are nudged about. */
  recipients: Map<PersonId, I[]>;
  /** Person not on Karyavali yet → their tasks (WhatsApp instead). */
  notOnApp: Map<PersonId, I[]>;
}

/**
 * What Nudge does to each selected task, with the rules of one task (`nudgeBlocker`). It is no
 * bulk change: nothing is written to the tasks, the `nudgeTasks` callable does it and checks again.
 */
export function planBulkNudge<I extends BulkItem>(
  items: readonly I[],
  opts: {
    pid: PersonId;
    isOnApp(personId: PersonId): boolean;
    /** Tasks this person already nudged about today. */
    nudgedToday: ReadonlySet<TaskId>;
  },
): BulkNudgePlan<I> {
  const plan: BulkNudgePlan<I> = {
    change: [],
    same: [],
    withParent: [],
    skipped: [],
    blocked: [],
    forEveryone: [],
    forApproval: [],
    stopsRepeat: [],
    recipients: new Map(),
    notOnApp: new Map(),
  };
  for (const item of items) {
    const reason = nudgeSkipReason(item, opts.pid, opts.nudgedToday);
    if (reason) {
      plan.skipped.push({ item, reason });
      continue;
    }
    plan.change.push(item);
    for (const id of nudgeTargets(asNudged(item), opts.pid)) {
      const map = opts.isOnApp(id) ? plan.recipients : plan.notOnApp;
      const list = map.get(id);
      if (list) list.push(item);
      else map.set(id, [item]);
    }
  }
  return plan;
}

const asNudged = ({ task, project }: BulkItem) => ({
  ...task,
  waitingFor: waitingApprover(task, project),
});

function nudgeSkipReason(
  item: BulkItem,
  pid: PersonId,
  nudgedToday: ReadonlySet<TaskId>,
): BulkSkipReason | null {
  const { task, role, project } = item;
  if (project?.archived) return 'project_archived';
  switch (nudgeBlocker(asNudged(item), pid, role)) {
    case 'linked_task':
      return 'linked_task';
    case 'not_open':
      return task.archived ? 'archived' : 'done';
    case 'no_assignees':
      return 'nobody_to_nudge';
    case 'cannot_nudge':
    case 'not_found':
      return 'view_only';
    case null:
      return nudgedToday.has(task.id) ? 'nudged_today' : null;
  }
}

/** Complete, or Reopen when every selected task is done. */
export function completeOrReopen(
  tasks: readonly Pick<Task, 'statusCategory'>[],
): 'complete' | 'reopen' {
  return tasks.length > 0 && tasks.every((t) => t.statusCategory === 'done')
    ? 'reopen'
    : 'complete';
}

/** Archive, or Unarchive when every selected task is archived (Search). */
export function archiveOrUnarchive(
  tasks: readonly Pick<Task, 'archived'>[],
): 'archive' | 'unarchive' {
  return tasks.length > 0 && tasks.every((t) => t.archived) ? 'unarchive' : 'archive';
}

/** The people on these tasks and on how many each, most tasks first. */
export function countAssignees(
  tasks: readonly Pick<Task, 'assigneeIds'>[],
): { personId: PersonId; count: number }[] {
  const counts = new Map<PersonId, number>();
  for (const t of tasks)
    for (const id of uniqueAssignees(t)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .map(([personId, count]) => ({ personId, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * "Unassign me": will this person no longer see the task? They saw it only as its assignee, unless
 * they are in the project, or made the task and nobody else is left on it.
 */
export function losesSight(
  { task, role }: { task: Pick<Task, 'assigneeIds' | 'creatorId'>; role: Role | null },
  pid: PersonId,
): boolean {
  if (role !== null || !task.assigneeIds.includes(pid)) return false;
  return task.creatorId !== pid || task.assigneeIds.some((id) => id !== pid);
}

/** Skipped tasks per reason, in `BULK_SKIP_REASONS` order, without empty ones. */
export function countSkips(
  skipped: readonly { reason: BulkSkipReason }[],
): { reason: BulkSkipReason; count: number }[] {
  return BULK_SKIP_REASONS.map((reason) => ({
    reason,
    count: skipped.filter((s) => s.reason === reason).length,
  })).filter((r) => r.count > 0);
}

// ---------------------------------------------------------------- the writes

/** The Status a changed task lands in (null: it stays, only a part is marked done). */
export function bulkTargetColumn(
  action: BulkAction,
  item: BulkItem,
  pid: PersonId,
  columnId?: string | null,
): string | null {
  if (isLifecycle(action) || isAboutPeople(action) || isField(action)) return null;
  const columns = sortColumns(item.project?.columns ?? []);
  const first = (category: Column['category']) => columns.find((c) => c.category === category);
  if (action === 'status') return columnId && !asksApprover(item, columnId, pid) ? columnId : null;
  const done = doneSet(item.task);
  if (action === 'complete') {
    if (approvesNow(item, pid)) return first('done')?.id ?? null;
    if (!mayFinish(item.task, item.project, pid)) return null;
    const waits =
      needsEveryone(item.task) &&
      uniqueAssignees(item.task).some((id) => id !== pid && !done.has(id));
    return waits ? null : (first('done')?.id ?? null);
  }
  const partsLeft = needsEveryone(item.task) && [...done].some((id) => id !== pid);
  return ((partsLeft ? first('in_progress') : null) ?? first('open'))?.id ?? null;
}

/** Firestore's arrayUnion and arrayRemove (this package has no Firestore). */
export interface ListWrites {
  add(ids: string[]): unknown;
  remove(ids: string[]): unknown;
}

/**
 * Assign or Unassign on one task. With `lists` only the picked people are added or removed, so
 * someone assigned meanwhile, for example while this phone was offline, stays. responsibleIds is
 * the creator while nobody is assigned; the server puts it right if that changed meanwhile.
 */
function peoplePatch<TS>(
  action: 'assign' | 'unassign',
  task: TaskForBulk<TS>,
  personIds: readonly PersonId[],
  pid: PersonId,
  lists: ListWrites | undefined,
  now?: TS,
): Patch<TS> {
  const ids = [...new Set(personIds)];
  if (ids.length === 0) throw new ContractError('required', 'personIds');
  const adding = action === 'assign';
  const next = adding
    ? [...task.assigneeIds, ...ids]
    : task.assigneeIds.filter((id) => !ids.includes(id));
  const patch = setAssignees(task, next, pid, now);
  if (!lists) return patch;
  const change = adding ? lists.add(ids) : lists.remove(ids);
  const fromCreator = adding ? task.assigneeIds.length === 0 : next.length === 0;
  return { ...patch, assigneeIds: change, ...(fromCreator ? {} : { responsibleIds: change }) };
}

/**
 * Due date, Priority or Tags on one task. With `lists`, adding or removing tags leaves tags someone
 * else set meanwhile alone; one change that does both writes the whole list.
 */
function fieldPatch<TS>(
  action: BulkAction,
  task: TaskForBulk<TS>,
  pid: PersonId,
  { due, priority, tags }: BulkFields,
  toTime: ((ms: number) => TS) | undefined,
  lists: ListWrites | undefined,
  now?: TS,
): Patch<TS> {
  if (action === 'due') {
    const next = due && dueAfter(task, due);
    if (!next || !toTime) throw new ContractError('required', 'dueAt');
    return editTask<TS>(
      pid,
      {
        dueAt: next.atMs === null ? null : toTime(next.atMs),
        dueHasTime: next.hasTime,
        dueDate: next.day,
        repeating: !!task.recurrence,
      },
      now,
    );
  }
  if (action === 'priority') {
    if (priority === undefined) throw new ContractError('required', 'priority');
    return editTask<TS>(pid, { priority }, now);
  }
  if (!tags) throw new ContractError('required', 'tagIds');
  const patch = editTask<TS>(pid, { tagIds: tagsAfter(task.tagIds ?? [], tags) }, now);
  if (!lists || (tags.add.length > 0 && tags.remove.length > 0)) return patch;
  return {
    ...patch,
    tagIds: tags.add.length > 0 ? lists.add([...tags.add]) : lists.remove([...tags.remove]),
  };
}

/** The patch for one changed task: what the single action writes, plus `bulkId`. */
export function bulkPatch<TS = ServerTimeMarker>(
  action: BulkAction,
  item: BulkItem<TS>,
  write: {
    pid: PersonId;
    bulkId: string;
    order: string;
    columnId?: string | null;
    personIds?: readonly PersonId[];
    fields?: BulkFields;
    /** Due date: a time as Firestore stores it. */
    toTime?: (ms: number) => TS;
    lists?: ListWrites;
  },
  now?: TS,
): Patch<TS> {
  const { task, role, project } = item;
  if (!project) throw new ContractError('required', 'project');
  if (!write.bulkId || write.bulkId.length > BULK_ID_MAX)
    throw new ContractError('invalid', 'bulkId');
  const base = { project, task, actorId: write.pid, order: write.order };
  const onlyOwnCompletion = taskPermissions(taskAccess(role, task, write.pid)).onlyOwnCompletion;
  let patch: Patch<TS>;
  if (action === 'complete') patch = completeTask(base, now);
  else if (action === 'archive' || action === 'unarchive')
    patch = setTaskArchived(write.pid, action === 'archive', now);
  else if (action === 'delete') patch = softDeleteTask(write.pid, now);
  else if (action === 'restore') patch = restoreTask(write.pid, now);
  else if (action === 'unassign_me') patch = unassignMe(task, write.pid, now);
  else if (action === 'assign' || action === 'unassign')
    patch = peoplePatch(action, task, write.personIds ?? [], write.pid, write.lists, now);
  else if (isField(action))
    patch = fieldPatch(action, task, write.pid, write.fields ?? {}, write.toTime, write.lists, now);
  else if (action === 'reopen')
    patch = needsEveryone(task)
      ? uncompleteTask({ ...base, onlyOwnCompletion }, now)
      : reopenTask({ ...base, onlyOwnCompletion }, now);
  else {
    const columnId = write.columnId;
    if (!columnId) throw new ContractError('required', 'columnId');
    patch =
      task.kind === 'mirror'
        ? placeMirror(
            {
              holderProject: project,
              mirror: task,
              columnId,
              order: write.order,
              actorId: write.pid,
            },
            now,
          )
        : moveTask({ ...base, columnId, onlyOwnCompletion }, now);
  }
  return { ...patch, bulkId: write.bulkId };
}
