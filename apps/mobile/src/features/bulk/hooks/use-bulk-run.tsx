import {
  countSkips,
  countSubtasksOf,
  losesSight,
  planBulk,
  type BulkAction,
  type BulkFields,
  type BulkPlan,
} from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { CS } from '@/features/tasks/collab-strings';
import { fmt, formatNumber, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { startBulkChange, type BulkTask } from '../data/bulk-write';
import { BKS } from '../strings';

import type { Selection } from '../selection';

const count = (n: number, one: string, other: string) => plural(n, { one, other });

/** Lines under "Change 4 of 6 tasks?": what is skipped and why, then what to know first. */
export function askLines(plan: BulkPlan<BulkTask>): string[] {
  const skips = countSkips(plan.skipped).map(({ reason, count: n }) =>
    count(n, BKS.skip[`${reason}One`], BKS.skip[reason]),
  );
  return [
    ...skips,
    ...(plan.skipped.length > 0 && plan.same.length > 0
      ? [count(plan.same.length, BKS.sameOne, BKS.same)]
      : []),
    ...(plan.blocked.length > 0 ? [count(plan.blocked.length, BKS.blockedOne, BKS.blocked)] : []),
    ...(plan.forApproval.length > 0
      ? [count(plan.forApproval.length, BKS.forApprovalOne, BKS.forApproval)]
      : []),
    ...(plan.forEveryone.length > 0
      ? [count(plan.forEveryone.length, BKS.forEveryoneOne, BKS.forEveryone)]
      : []),
    ...(plan.stopsRepeat.length > 0
      ? [count(plan.stopsRepeat.length, BKS.stopsRepeatOne, BKS.stopsRepeat)]
      : []),
  ];
}

/** Unassign me: which of them the person can no longer open. */
function sightLine(change: readonly BulkTask[], pid: string): string {
  const n = change.length;
  const lost = change.filter((i) => losesSight(i, pid)).length;
  if (lost === 0) return count(n, BKS.keepSeeingOne, BKS.keepSeeing);
  if (lost === n) return count(n, BKS.stopSeeingAllOne, BKS.stopSeeingAll);
  return count(lost, BKS.stopSeeingOne, BKS.stopSeeing);
}

/** Archive, Delete and Unassign me always ask, and say what happens to the tasks. */
function consequences(
  action: BulkAction,
  change: readonly BulkTask[],
  tasksIn: (projectId: string) => readonly TaskDoc[],
  pid: string,
): string[] {
  const n = change.length;
  if (action === 'archive') return [count(n, BKS.archiveBodyOne, BKS.archiveBody)];
  if (action === 'unassign_me') return [sightLine(change, pid)];
  if (action !== 'delete') return [];
  const tasks = change.map((i) => i.task);
  const subtasks = countSubtasksOf(
    tasks,
    [...new Set(tasks.map((t) => t.projectId))].flatMap((id) =>
      tasksIn(id).filter((t) => t.projectId === id),
    ),
  );
  const linked = tasks.filter((t) => t.kind === 'mirror').length;
  const removed =
    subtasks === 0
      ? count(n, BKS.removedOne, BKS.removed)
      : n === 1
        ? count(subtasks, BKS.removedOneWithOne, BKS.removedOneWith)
        : count(subtasks, BKS.removedWithOne, BKS.removedWith);
  return [
    `${removed} ${count(n, BKS.whoRestoresOne, BKS.whoRestores)}`,
    ...(linked > 0 ? [count(linked, BKS.linkedRemovedOne, BKS.linkedRemoved)] : []),
  ];
}

function askTitle(action: BulkAction, change: number, total: number, skips: boolean): string {
  const A = BKS.ask;
  if (skips) return fmt(A[action], { n: formatNumber(change), m: formatNumber(total) });
  if (action === 'archive') return count(change, A.archiveAllOne, A.archiveAll);
  if (action === 'delete') return count(change, A.deleteAllOne, A.deleteAll);
  if (action === 'unassign_me') return count(change, A.unassignMeAllOne, A.unassignMeAll);
  // Asked without skipped tasks only when repeating ones lose their date.
  if (action === 'due') return count(change, A.dueAllOne, A.dueAll);
  return action === 'status'
    ? count(change, A.statusAllOne, A.statusAll)
    : count(change, A.completeAllOne, A.completeAll);
}

type Options = {
  selection: Selection;
  tasksIn(projectId: string): readonly TaskDoc[];
};

export type RunOptions = {
  columnId?: string | null;
  personIds?: readonly string[];
  fields?: BulkFields;
  /** Assign: more people follow (not on Karyavali yet). Gets the tasks once the change starts. */
  afterwards?(items: readonly BulkTask[]): void;
  /** Assign: offers an invite with the result. */
  onInvite?(): void;
};

/**
 * Doing one bulk action (KD-48). If some tasks are skipped, or the action always asks, the person
 * is told before anything is saved. Starting it stops selecting; Cancel keeps the selection.
 */
export function useBulkRun({ selection, tasksIn }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { confirm, element } = useConfirm();

  const run = (
    action: BulkAction,
    items: readonly BulkTask[],
    { columnId = null, personIds, fields, afterwards, onInvite }: RunOptions = {},
  ) => {
    // With more people to come, any task that can get someone counts.
    const plan = planBulk(action, items, {
      pid,
      columnId,
      personIds: afterwards ? [] : personIds,
      fields,
    });
    if (plan.change.length === 0) return;
    const start = () => {
      selection.stop();
      if (afterwards) {
        const known = planBulk(action, items, { pid, personIds });
        if (personIds?.length && known.change.length > 0)
          startBulkChange({
            action,
            personIds,
            items: known.change,
            skipped: known.skipped.length,
            tasksIn,
            onTryAgain: selection.select,
          });
        afterwards(plan.change);
        return;
      }
      startBulkChange({
        action,
        columnId,
        personIds,
        fields,
        onInvite,
        items: plan.change,
        skipped: plan.skipped.length,
        tasksIn,
        onTryAgain: selection.select,
      });
    };
    const lines = [...consequences(action, plan.change, tasksIn, pid), ...askLines(plan)];
    if (lines.length === 0) {
      start();
      return;
    }
    confirm({
      // Subtasks that go with their parent are in the text, not in the numbers.
      title: askTitle(
        action,
        plan.change.length,
        items.length - plan.withParent.length,
        plan.skipped.length > 0,
      ),
      description: lines.join('\n'),
      confirmLabel:
        action === 'status' || action === 'due' || action === 'priority' || action === 'tags'
          ? BKS.ask.statusConfirm
          : action === 'unassign_me'
            ? CS.unassign.confirm
            : BKS[action],
      cancelLabel: BKS.ask.cancel,
      // D15: red, as for one task.
      destructive: action === 'archive' || action === 'delete',
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: start,
    });
  };

  return { run, element };
}
