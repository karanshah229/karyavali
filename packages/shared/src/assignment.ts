/**
 * Assignees and completion (M2: B7, F12, L3). Several people can be assigned
 * to one task. The completion mode decides when the task is done:
 *
 * - `any` ("Anyone completes", the default): the first person to complete it
 *   finishes the task.
 * - `all` ("Everyone completes"): each assignee completes their part
 *   ("1 of 2 done"); the task is done when every assignee has.
 *
 * Stored values stay `any` / `all` (unchanged since M0); the UI labels are
 * "Anyone completes" / "Everyone completes" (`COMPLETION_MODE_LABEL`).
 * New tasks take the project's `defaultCompletionMode`.
 *
 * Server side, onTaskWrite moves a task to the first Done status when its
 * completion becomes complete (for example the last assignee completed while
 * offline, or an assignee who had not completed was removed). It never moves
 * a task out of Done: an explicit move into a Done status counts as done.
 */
import type { ProjectForApprover, TaskForApprover } from './approver';
import { completionProgress, isTaskComplete } from './completion';
import { moveTask, reopenTask, serverTimeOr, stampPatch, without, type Patch } from './contracts';
import type { ServerTimeMarker } from './contracts';
import { computeResponsibleIds } from './task';
import {
  DEFAULT_ASSIGNEE_CREATOR,
  type Column,
  type Completion,
  type CompletionMode,
  type DefaultAssignee,
  type PersonId,
  type Project,
  type Task,
} from './types';
import { ContractError, firstColumnOf, LIMITS } from './validation';

/** UI labels (ux-spec J5 / T3). */
export const COMPLETION_MODE_LABEL: Readonly<Record<CompletionMode, string>> = {
  any: 'Anyone completes',
  all: 'Everyone completes',
};

function cleanIds(ids: readonly PersonId[]): PersonId[] {
  const out = [...new Set(ids.filter((v) => typeof v === 'string' && v.length > 0))];
  if (out.length > LIMITS.maxAssignees) throw new ContractError('too_many', 'assigneeIds');
  return out;
}

type TaskForAssign = Pick<Task<unknown>, 'creatorId'>;

/**
 * Replace the assignees (editors only). Also writes responsibleIds so My
 * Tasks is right offline. Completion entries of removed people are kept (they
 * stay in History and no longer count in "Everyone completes").
 *
 * Assigning someone who is not a member gives them task-only access. To also
 * add them to the project, write `buildMember({... via: 'assignment'})` in the
 * same batch.
 */
export function setAssignees<TS = ServerTimeMarker>(
  task: TaskForAssign,
  assigneeIds: readonly PersonId[],
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const ids = cleanIds(assigneeIds);
  return stampPatch(actorId, serverTimeOr(now), {
    assigneeIds: ids,
    responsibleIds: computeResponsibleIds(ids, task.creatorId),
  });
}

type ProjectForDefault = Pick<Project<unknown>, 'memberIds' | 'defaultAssignee'>;

/**
 * KD-41: the project's Default assignee as it applies now: `'creator'`, a personId that is
 * still one of the project's people, or null (none set, or that person has left; a Function
 * also clears it then).
 */
export function liveDefaultAssignee(project: ProjectForDefault): DefaultAssignee | null {
  const value = project.defaultAssignee;
  if (typeof value !== 'string' || !value) return null;
  if (value === DEFAULT_ASSIGNEE_CREATOR) return value;
  return project.memberIds.includes(value) ? value : null;
}

/**
 * KD-41: who a new task or subtask made by `creatorId` starts assigned to, or null. A new task's
 * draft can change it before the task is written; a subtask's Assignees row changes it after.
 */
export function defaultAssigneeFor(
  project: ProjectForDefault,
  creatorId: PersonId,
): PersonId | null {
  const value = liveDefaultAssignee(project);
  if (value === DEFAULT_ASSIGNEE_CREATOR) return creatorId || null;
  return value;
}

/** Add one assignee (no-op payload if already assigned). */
export function addAssignee<TS = ServerTimeMarker>(
  task: TaskForAssign & Pick<Task<unknown>, 'assigneeIds'>,
  personId: PersonId,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!personId) throw new ContractError('required', 'personId');
  return setAssignees(task, [...task.assigneeIds, personId], actorId, now);
}

/** Remove one assignee. */
export function removeAssignee<TS = ServerTimeMarker>(
  task: TaskForAssign & Pick<Task<unknown>, 'assigneeIds'>,
  personId: PersonId,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  return setAssignees(
    task,
    task.assigneeIds.filter((id) => id !== personId),
    actorId,
    now,
  );
}

/**
 * "Unassign me" (ux-spec E16): an assignee removes only themselves. Allowed
 * for task-only people too. History records `assignee_removed` with
 * `meta.self: true`.
 */
export function unassignMe<TS = ServerTimeMarker>(
  task: TaskForAssign & Pick<Task<unknown>, 'assigneeIds'>,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!task.assigneeIds.includes(actorId)) throw new ContractError('not_allowed', 'assigneeIds');
  const ids = task.assigneeIds.filter((id) => id !== actorId);
  return stampPatch(actorId, serverTimeOr(now), {
    assigneeIds: ids,
    responsibleIds: ids.length > 0 ? ids : [task.creatorId],
  });
}

/** Change the task's completion mode (editors). Same as `editTask({ completionMode })`. */
export function setCompletionMode<TS = ServerTimeMarker>(
  actorId: PersonId,
  mode: CompletionMode,
  now?: TS,
): Patch<TS> {
  if (mode !== 'any' && mode !== 'all') throw new ContractError('invalid', 'completionMode');
  return stampPatch(actorId, serverTimeOr(now), { 'completion.mode': mode });
}

type ProjectForTask = Pick<Project<unknown>, 'columns'> & ProjectForApprover;
type TaskForCompletion<TS> = Pick<Task<TS>, 'statusCategory' | 'completion' | 'assigneeIds'> &
  TaskForApprover;

export interface UncompleteInput<TS> {
  project: ProjectForTask;
  task: TaskForCompletion<TS>;
  actorId: PersonId;
  /** Order key in the target status (used only when the task leaves Done). */
  order: string;
  /** True for task-only people: only their own entry changes. */
  onlyOwnCompletion?: boolean;
}

/**
 * Undo my completion ("Mark my part not done" / "Reopen", ux-spec E22).
 * - Task done, `onlyOwnCompletion` or "Everyone completes": only my entry is
 *   removed; the task goes to the first In progress status when others'
 *   parts remain done, else to the first Not started status (`order` is the
 *   key there).
 * - Task done, editor, "Anyone completes": reopened, all entries cleared.
 * - Task not done yet (1 of 2): only my entry is removed, it stays put.
 */
export function uncompleteTask<TS = ServerTimeMarker>(
  input: UncompleteInput<TS>,
  now?: TS,
): Patch<TS> {
  const ownOnly = input.onlyOwnCompletion === true || input.task.completion.mode === 'all';
  if (input.task.statusCategory === 'done' && ownOnly) {
    const rest = { ...input.task.completion.doneBy };
    delete rest[input.actorId];
    const target =
      Object.keys(rest).length > 0
        ? (firstColumnOf(input.project.columns, 'in_progress') ??
          firstColumnOf(input.project.columns, 'open'))
        : firstColumnOf(input.project.columns, 'open');
    if (!target) throw new ContractError('no_open_status', 'columns');
    return moveTask(
      {
        project: input.project,
        task: input.task,
        columnId: target.id,
        order: input.order,
        actorId: input.actorId,
        onlyOwnCompletion: true,
      },
      now,
    );
  }
  if (input.task.statusCategory === 'done') {
    return reopenTask(
      {
        project: input.project,
        task: input.task,
        actorId: input.actorId,
        order: input.order,
        ...(input.onlyOwnCompletion !== undefined
          ? { onlyOwnCompletion: input.onlyOwnCompletion }
          : {}),
      },
      now,
    );
  }
  const doneBy = { ...input.task.completion.doneBy };
  delete doneBy[input.actorId];
  const photos = input.task.completion.photos ?? {};
  return stampPatch(input.actorId, serverTimeOr(now), {
    'completion.doneBy': doneBy,
    ...(input.actorId in photos ? { 'completion.photos': without(photos, input.actorId) } : {}),
  });
}

/** One person's completion state on a task. */
export type PersonCompletion = 'done' | 'not_done' | 'not_assigned';

export function personCompletion(
  task: Pick<Task<unknown>, 'assigneeIds' | 'completion'>,
  personId: PersonId,
): PersonCompletion {
  if (personId in (task.completion.doneBy ?? {})) return 'done';
  return task.assigneeIds.includes(personId) ? 'not_done' : 'not_assigned';
}

export interface CompletionSummary<TS> {
  mode: CompletionMode;
  /** Task-level: complete by its mode (status aside). */
  complete: boolean;
  /** Over current assignees ("1 of 2 done"). */
  done: number;
  total: number;
  /** Per current assignee, in assignee order. */
  people: { personId: PersonId; done: boolean; at: TS | null }[];
  /** Show the progress line: "Everyone completes" with 2+ assignees. */
  showProgress: boolean;
}

/** Everything T3's Assignees row and the card progress ring need. */
export function completionSummary<TS>(
  task: Pick<Task<TS>, 'assigneeIds'> & { completion: Completion<TS> },
): CompletionSummary<TS> {
  const doneBy = task.completion.doneBy ?? {};
  const assignees = [...new Set(task.assigneeIds)];
  const { done, total } = completionProgress(task.completion, assignees);
  return {
    mode: task.completion.mode,
    complete: isTaskComplete(task.completion, assignees),
    done,
    total,
    people: assignees.map((personId) => ({
      personId,
      done: personId in doneBy,
      at: doneBy[personId] ?? null,
    })),
    showProgress: task.completion.mode === 'all' && assignees.length >= 2,
  };
}

/**
 * Server resolution (used by onTaskWrite, exported for tests and for the app
 * to predict it offline): the move to make when the completion is complete
 * but the task is not in a Done status, else null.
 */
export function completionResolution(
  task: Pick<Task<unknown>, 'statusCategory' | 'assigneeIds' | 'completion'>,
  columns: readonly Column[],
): { columnId: string } | null {
  if (task.statusCategory === 'done') return null;
  if (!isTaskComplete(task.completion, task.assigneeIds)) return null;
  const done = [...columns]
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))
    .find((c) => c.category === 'done');
  return done ? { columnId: done.id } : null;
}
