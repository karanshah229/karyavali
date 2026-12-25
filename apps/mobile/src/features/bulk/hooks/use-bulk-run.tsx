import {
  countSkips,
  countSubtasksOf,
  planBulk,
  type BulkAction,
  type BulkPlan,
} from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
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
    ...(plan.forEveryone.length > 0
      ? [count(plan.forEveryone.length, BKS.forEveryoneOne, BKS.forEveryone)]
      : []),
  ];
}

/** Archive and Delete always ask, and say where the tasks go. */
function consequences(
  action: BulkAction,
  change: readonly BulkTask[],
  tasksIn: (projectId: string) => readonly TaskDoc[],
): string[] {
  const n = change.length;
  if (action === 'archive') return [count(n, BKS.archiveBodyOne, BKS.archiveBody)];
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
  return action === 'status'
    ? count(change, A.statusAllOne, A.statusAll)
    : count(change, A.completeAllOne, A.completeAll);
}

type Options = {
  selection: Selection;
  tasksIn(projectId: string): readonly TaskDoc[];
};

/**
 * Doing one bulk action (KD-48). If some tasks are skipped, or the action always asks, the person
 * is told before anything is saved. Starting it stops selecting; Cancel keeps the selection.
 */
export function useBulkRun({ selection, tasksIn }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { confirm, element } = useConfirm();

  const run = (action: BulkAction, items: readonly BulkTask[], columnId: string | null = null) => {
    const plan = planBulk(action, items, { pid, columnId });
    if (plan.change.length === 0) return;
    const start = () => {
      selection.stop();
      startBulkChange({
        action,
        columnId,
        items: plan.change,
        skipped: plan.skipped.length,
        tasksIn,
        onTryAgain: selection.select,
      });
    };
    const lines = [...consequences(action, plan.change, tasksIn), ...askLines(plan)];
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
      confirmLabel: action === 'status' ? BKS.ask.statusConfirm : BKS[action],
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
