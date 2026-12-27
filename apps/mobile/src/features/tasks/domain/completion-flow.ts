import {
  decidingApprover,
  isBlocked,
  isTaskComplete,
  isWaitingForApproval,
  mayFinish,
  type ProjectForApprover,
} from '@karyavali/shared';

import type { TaskDoc } from '@/data/types';

/**
 * Completion decisions for the circle, the per-person lines and moves into a Done status
 * (ux-spec 12.4.2, 12.8, F3). Pure: the UI asks what a tap means and which alert (if any) must
 * come first, then writes.
 */

type TaskForCompletion = Pick<
  TaskDoc,
  'statusCategory' | 'assigneeIds' | 'completion' | 'openBlockerCount' | 'openBlockerIds'
> &
  Partial<Pick<TaskDoc, 'approver' | 'kind'>>;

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
  | { kind: 'complete-for-everyone' }
  /** KD-94: everyone has finished and I am the approver. */
  | { kind: 'approve' }
  /** KD-94: my part is finished; `completes`: the approver is asked now. */
  | { kind: 'ask'; completes: boolean; approverId: string }
  /** KD-94: nothing I can do: it waits for the approver, or only they can finish it. */
  | { kind: 'approver-only'; waiting: boolean; approverId: string };

const doneIds = (task: Pick<TaskDoc, 'completion'>) =>
  new Set(Object.keys(task.completion.doneBy ?? {}));

/** What tapping the completion circle (or ring) means for `pid`. */
export function circleIntent(
  task: TaskForCompletion,
  pid: string | null,
  project?: ProjectForApprover | null,
): CircleIntent {
  const everyone = everyoneMode(task);
  if (task.statusCategory === 'done')
    return everyone ? { kind: 'reopen-part' } : { kind: 'reopen' };
  const waiting = isWaitingForApproval(task, project);
  const approverId = decidingApprover(task, project);
  if (approverId && !mayFinish(task, project, pid ?? '')) {
    if (pid && doneIds(task).has(pid)) return { kind: 'part-undone' };
    if (!pid || waiting || (everyone && !task.assigneeIds.includes(pid)))
      return { kind: 'approver-only', waiting, approverId };
    const doneBy = { ...task.completion.doneBy, [pid]: null };
    const completes = isTaskComplete({ mode: task.completion.mode, doneBy }, task.assigneeIds);
    return { kind: 'ask', completes, approverId };
  }
  if (waiting) return { kind: 'approve' };
  if (!everyone) return { kind: 'complete' };
  const assignees = [...new Set(task.assigneeIds)];
  if (!pid || !assignees.includes(pid)) return { kind: 'complete-for-everyone' };
  const done = doneIds(task);
  if (done.has(pid)) return { kind: 'part-undone' };
  return { kind: 'part-done', completes: assignees.every((id) => id === pid || done.has(id)) };
}

/** Does this write complete or reopen the task, or only change my part? */
export function movesTask(intent: CircleIntent): boolean {
  if (intent.kind === 'part-done') return intent.completes;
  return !['part-undone', 'ask', 'approver-only'].includes(intent.kind);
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
 * Alerts before an action completes the task. `move-to-done` = status pill, Move to, drag or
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
    case 'ask':
      return { notDoneIds: [], blocked: action.completes && blocked };
    case 'complete':
    case 'approve':
      return { notDoneIds: [], blocked };
    default:
      return NO_GATE;
  }
}

/**
 * KD-94: moving the task to a Status that counts as done. Null: just move it. Otherwise it is the
 * same as tapping the circle; someone who has finished already does not take that back this way.
 */
export function moveToDoneIntent(
  task: TaskForCompletion,
  pid: string | null,
  project: ProjectForApprover | null | undefined,
): CircleIntent | null {
  const approverId = decidingApprover(task, project);
  if (!approverId || task.statusCategory === 'done' || mayFinish(task, project, pid ?? ''))
    return null;
  const intent = circleIntent(task, pid, project);
  if (intent.kind !== 'part-undone') return intent;
  return { kind: 'approver-only', waiting: isWaitingForApproval(task, project), approverId };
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
