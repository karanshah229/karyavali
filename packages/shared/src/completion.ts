import type { Completion, CompletionMode, PersonId } from './types';

/**
 * Completion rules for multi-assignee tasks.
 *
 * - `any`: the first person to mark it done finishes the task.
 * - `all`: done when every current assignee is in `doneBy`.
 *
 * A task with no assignees is complete as soon as anyone marks it done, in
 * either mode. People in `doneBy` who are no longer assignees do not count in
 * `all` mode (but do count in `any`, since "someone did it" still holds).
 */
export function isTaskComplete(
  completion: Pick<Completion<unknown>, 'mode' | 'doneBy'>,
  assigneeIds: readonly PersonId[],
): boolean {
  const done = Object.keys(completion.doneBy ?? {});
  if (done.length === 0) return false;
  if (completion.mode === 'any' || assigneeIds.length === 0) return true;
  const doneSet = new Set(done);
  return assigneeIds.every((id) => doneSet.has(id));
}

export interface CompletionProgress {
  done: number;
  total: number;
}

/** "2 of 3 done" style progress over current assignees. */
export function completionProgress(
  completion: Pick<Completion<unknown>, 'doneBy'>,
  assigneeIds: readonly PersonId[],
): CompletionProgress {
  const doneSet = new Set(Object.keys(completion.doneBy ?? {}));
  const unique = [...new Set(assigneeIds)];
  return { done: unique.filter((id) => doneSet.has(id)).length, total: unique.length };
}

/** Return a new completion with `personId` marked done at `at`. */
export function markDone<TS>(
  completion: Completion<TS>,
  personId: PersonId,
  at: TS,
): Completion<TS> {
  return { ...completion, doneBy: { ...completion.doneBy, [personId]: at } };
}

/** Return a new completion with `personId` removed from `doneBy`. */
export function markNotDone<TS>(completion: Completion<TS>, personId: PersonId): Completion<TS> {
  const doneBy = { ...completion.doneBy };
  delete doneBy[personId];
  return { ...completion, doneBy };
}

/** The mode a new task gets: the project default, else "any". */
export function defaultCompletionMode(
  projectDefault: CompletionMode | null | undefined,
): CompletionMode {
  return projectDefault === 'all' ? 'all' : 'any';
}
