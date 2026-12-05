import { isBlocked } from '@karyavali/shared';

import type { TaskDoc } from '@/data/types';

/**
 * Completion decisions for the circle, the per-person lines and moves into a Done status
 * (ux-spec 12.4.2, 12.8, F3). Pure: the UI asks what a tap means and which alert (if any) must
 * come first, then writes.
 */

type TaskForCompletion = Pick<
  TaskDoc,
  'statusCategory' | 'assigneeIds' | 'completion' | 'openBlockerCount' | 'openBlockerIds'
>;

/** "Everyone completes" only has an effect with 2+ assignees (12.4.2). */
export function everyoneMode(task: Pick<TaskDoc, 'completion' | 'assigneeIds'>): boolean {
  return task.completion.mode === 'all' && new Set(task.assigneeIds).size >= 2;
}

export type CircleIntent =
  /** Reopen (Anyone completes): back to the first Not started status. */
  | { kind: 'reopen' }
  /** Reopen in Everyone completes: only my entry goes; In progress if other parts stay done. */
  | { kind: 'reopen-part' }
  /** Mark my part done; `completes` when I am the last one. */
  | { kind: 'part-done'; completes: boolean }
  | { kind: 'part-undone' }
  /** Anyone completes (or 0–1 assignees): completes for everyone. */
  | { kind: 'complete' }
  /** Not an assignee in Everyone completes: "Complete for everyone?". */
  | { kind: 'complete-for-everyone' };

const doneIds = (task: Pick<TaskDoc, 'completion'>) =>
  new Set(Object.keys(task.completion.doneBy ?? {}));

/** What tapping the completion circle (or ring) means for `pid`. */
export function circleIntent(task: TaskForCompletion, pid: string | null): CircleIntent {
  const everyone = everyoneMode(task);
  if (task.statusCategory === 'done')
    return everyone ? { kind: 'reopen-part' } : { kind: 'reopen' };
  if (!everyone) return { kind: 'complete' };
  const assignees = [...new Set(task.assigneeIds)];
  if (!pid || !assignees.includes(pid)) return { kind: 'complete-for-everyone' };
  const done = doneIds(task);
  if (done.has(pid)) return { kind: 'part-undone' };
  return { kind: 'part-done', completes: assignees.every((id) => id === pid || done.has(id)) };
}

export type CompletionGate = {
  /** Assignees (not the actor) whose part is not done: "Complete for everyone?" line. */
  notDoneIds: string[];
  /** The task is Blocked and this would complete it (T13). */
  blocked: boolean;
};

export const NO_GATE: CompletionGate = { notDoneIds: [], blocked: false };

export function needsConfirm(gate: CompletionGate): boolean {
  return gate.blocked || gate.notDoneIds.length > 0;
}

/**
 * Alerts before an action completes the task. `move-to-done` = status pill, Move to…, drag or
 * swipe into a Done status; others come from `circleIntent`. One alert, never two (12.8).
 */
export function completionGate(
  task: TaskForCompletion,
  pid: string | null,
  action: CircleIntent | { kind: 'move-to-done' },
): CompletionGate {
  if (task.statusCategory === 'done') return NO_GATE;
  const blocked = isBlocked(task);
  switch (action.kind) {
    case 'move-to-done':
    case 'complete-for-everyone': {
      const done = doneIds(task);
      const notDoneIds = everyoneMode(task)
        ? [...new Set(task.assigneeIds)].filter((id) => id !== pid && !done.has(id))
        : [];
      return { notDoneIds, blocked };
    }
    case 'part-done':
      return { notDoneIds: [], blocked: action.completes && blocked };
    case 'complete':
      return { notDoneIds: [], blocked };
    default:
      return NO_GATE;
  }
}

/** Ring arcs: one per assignee, mine drawn last (12.4.2). */
export function ringArcs(
  task: Pick<TaskDoc, 'assigneeIds' | 'completion'>,
  pid: string | null,
): { personId: string; done: boolean }[] {
  const done = doneIds(task);
  const ids = [...new Set(task.assigneeIds)];
  const ordered = pid && ids.includes(pid) ? [...ids.filter((i) => i !== pid), pid] : ids;
  return ordered.map((personId) => ({ personId, done: done.has(personId) }));
}
