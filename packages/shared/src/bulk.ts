/**
 * Bulk actions on tasks (KD-48, .ai/rfcs/KD-48-bulk-actions.md): Change Status, Complete, Reopen
 * (slice 2), Archive, Unarchive, Delete and Restore (slice 3).
 *
 * - `planBulk` says what an action does to each selected task: changed, already so, or skipped
 *   with a reason. The bar, the sheets and the write all use it.
 * - `bulkPatch` is the write for one task: the same patch as the single action, plus `bulkId`.
 * - The app writes `people/{pid}/bulkChanges/{bulkId}` first, then the tasks in groups of
 *   `BULK_BATCH`. onTaskWrite stores each task's notifications as a part of that record; when all
 *   expected parts are in, each person gets one Inbox row and at most one push.
 */
import { uncompleteTask } from './assignment';
import {
  completeTask,
  moveTask,
  reopenTask,
  restoreTask,
  serverTimeOr,
  setTaskArchived,
  softDeleteTask,
  type ServerTimeMarker,
} from './contracts';
import type { Patch } from './contracts';
import { taskAccess, taskPermissions } from './members';
import { mirrorPlacementAllowed, placeMirror } from './mirrors';
import { isBlocked } from './relations';
import type { Column, PersonId, ProjectId, Role, Task, TaskId } from './types';
import { ContractError, sortColumns } from './validation';

export const BULK_ACTIONS = [
  'status',
  'complete',
  'reopen',
  'archive',
  'unarchive',
  'delete',
  /** Deleted tasks only; out of the archive is `unarchive`. */
  'restore',
] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Tasks per Firestore batch (rules allow 1,000 expressions a batch; 100 is the size tested). */
export const BULK_BATCH = 100;
/** Selections larger than this show "Saving 300 of 1,240 tasks". */
export const BULK_PROGRESS_FROM = 100;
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
  | 'archived'
  | 'deletedAt'
  | 'parentId'
  | 'ancestorIds'
  | 'openBlockerCount'
  | 'openBlockerIds'
  | 'linkState'
  | 'snapshot'
>;

export interface BulkItem<TS = unknown> {
  task: TaskForBulk<TS> & { id: TaskId; projectId: ProjectId };
  /** The viewer's role in the task's project (null: not a member). */
  role: Role | null;
  /** null: this phone doesn't know the project (yet). */
  project: { columns: Column[]; archived?: boolean } | null;
}

export type BulkSkipReason =
  | 'view_only'
  | 'archived'
  | 'linked_task'
  | 'project_archived'
  /** Everyone has to complete it and the viewer isn't one of them. */
  | 'not_your_part';
/** The order the reasons are listed in. */
export const BULK_SKIP_REASONS: readonly BulkSkipReason[] = [
  'view_only',
  'archived',
  'linked_task',
  'project_archived',
  'not_your_part',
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
}

const uniqueAssignees = (t: Pick<TaskForBulk, 'assigneeIds'>) => [...new Set(t.assigneeIds)];
const needsEveryone = (t: Pick<TaskForBulk, 'assigneeIds' | 'completion'>) =>
  t.completion.mode === 'all' && uniqueAssignees(t).length >= 2;
const doneSet = (t: Pick<TaskForBulk, 'completion'>) =>
  new Set(Object.keys(t.completion.doneBy ?? {}));

const isLifecycle = (action: BulkAction) =>
  action === 'archive' || action === 'unarchive' || action === 'delete' || action === 'restore';

/** Already as `action` would make it (Change Status and Complete have their own checks). */
function alreadySo(action: BulkAction, task: TaskForBulk): boolean {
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

function skipReason(
  item: BulkItem,
  action: BulkAction,
  pid: PersonId,
  columnId: string | null,
): BulkSkipReason | null {
  const { task, role, project } = item;
  if (!project) return 'view_only';
  const access = taskPermissions(taskAccess(role, task, pid));
  const mirror = task.kind === 'mirror';
  // A Linked task has no people of its own: only Owners and Members place it.
  if (mirror ? !access.edit : !access.changeStatus) return 'view_only';
  // As for one task: only someone who can edit; a deleted task of an archived project comes back.
  if (action === 'restore') return access.edit ? null : 'view_only';
  if (isLifecycle(action) && !access.edit) return 'view_only';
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
  if (
    action === 'complete' &&
    task.statusCategory !== 'done' &&
    needsEveryone(task) &&
    !task.assigneeIds.includes(pid)
  )
    return 'not_your_part';
  return null;
}

/**
 * What `action` does to each selected task. For `status`, `columnId` is the chosen Status, or null
 * before one is picked (then every task the viewer may move counts as a change).
 */
export function planBulk<I extends BulkItem>(
  action: BulkAction,
  items: readonly I[],
  opts: { pid: PersonId; columnId?: string | null },
): BulkPlan<I> {
  const plan: BulkPlan<I> = {
    change: [],
    same: [],
    withParent: [],
    skipped: [],
    blocked: [],
    forEveryone: [],
  };
  const columnId = opts.columnId ?? null;
  for (const item of items) {
    const { task, project } = item;
    // Already in the chosen Status: nothing to do and nothing to explain.
    if (action === 'status' && columnId !== null && task.columnId === columnId) {
      plan.same.push(item);
      continue;
    }
    if (alreadySo(action, task)) {
      plan.same.push(item);
      continue;
    }
    const reason = skipReason(item, action, opts.pid, columnId);
    if (reason) {
      plan.skipped.push({ item, reason });
      continue;
    }
    if (isLifecycle(action)) {
      plan.change.push(item);
      continue;
    }
    const isDone = task.statusCategory === 'done';
    const everyone = needsEveryone(task);
    const done = doneSet(task);
    const mine = everyone && done.has(opts.pid);
    if (action === 'complete' ? isDone || mine : action === 'reopen' && !isDone) {
      plan.same.push(item);
      continue;
    }
    plan.change.push(item);
    if (isDone || task.kind === 'mirror') continue;
    const others = uniqueAssignees(task).filter((id) => id !== opts.pid && !done.has(id));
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
  if (isLifecycle(action)) return null;
  const columns = sortColumns(item.project?.columns ?? []);
  const first = (category: Column['category']) => columns.find((c) => c.category === category);
  if (action === 'status') return columnId ?? null;
  const done = doneSet(item.task);
  if (action === 'complete') {
    const waits =
      needsEveryone(item.task) &&
      uniqueAssignees(item.task).some((id) => id !== pid && !done.has(id));
    return waits ? null : (first('done')?.id ?? null);
  }
  const partsLeft = needsEveryone(item.task) && [...done].some((id) => id !== pid);
  return ((partsLeft ? first('in_progress') : null) ?? first('open'))?.id ?? null;
}

/** The patch for one changed task: what the single action writes, plus `bulkId`. */
export function bulkPatch<TS = ServerTimeMarker>(
  action: BulkAction,
  item: BulkItem<TS>,
  write: { pid: PersonId; bulkId: string; order: string; columnId?: string | null },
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
