import * as React from 'react';
import { useStore } from 'zustand';

import {
  completeOrReopen,
  countSkips,
  planBulk,
  sortColumns,
  type BulkAction,
  type Column,
} from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { formatNumber, fmt, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { startBulkChange, type BulkTask } from '../data/bulk-write';
import { BKS } from '../strings';

import type { Selection } from '../selection';

/** What one ticked task does today, from the screen's own task menu (asks first when needed). */
export type SingleTaskActions = {
  /** `onDone` runs when the change is really made (not on Cancel). */
  complete(task: TaskDoc, onDone: () => void): void;
  move(task: TaskDoc, columnId: string, onDone: () => void): void;
};

type Options = {
  selection: Selection;
  itemOf(key: string): BulkTask | null;
  tasksIn(projectId: string): readonly TaskDoc[];
  single: SingleTaskActions;
};

/** Lines under "Change 4 of 6 tasks?": what is skipped and why, then what to know first. */
export function askLines(plan: ReturnType<typeof planBulk<BulkTask>>): string[] {
  const n = (count: number, one: string, other: string) => plural(count, { one, other });
  const skips = countSkips(plan.skipped).map(({ reason, count }) =>
    n(count, BKS.skip[`${reason}One`], BKS.skip[reason]),
  );
  return [
    ...skips,
    ...(plan.skipped.length > 0 && plan.same.length > 0
      ? [n(plan.same.length, BKS.sameOne, BKS.same)]
      : []),
    ...(plan.blocked.length > 0 ? [n(plan.blocked.length, BKS.blockedOne, BKS.blocked)] : []),
    ...(plan.forEveryone.length > 0
      ? [n(plan.forEveryone.length, BKS.forEveryoneOne, BKS.forEveryone)]
      : []),
  ];
}

function askTitle(action: BulkAction, change: number, total: number, skips: boolean): string {
  const vars = { n: formatNumber(change), m: formatNumber(total) };
  if (skips) return fmt(BKS.ask[action], vars);
  return action === 'status'
    ? plural(change, { one: BKS.ask.statusAllOne, other: BKS.ask.statusAll })
    : plural(change, { one: BKS.ask.completeAllOne, other: BKS.ask.completeAll });
}

/**
 * What the ticked tasks allow, and doing it (KD-48). One ticked task goes through the same path as
 * its menu does (ordinary notification, the same questions); two or more become one bulk change.
 * An action is there when at least one ticked task allows it; if some are skipped, the person is
 * told before anything is saved. Starting an action stops selecting; Cancel keeps the selection.
 */
export function useBulkActions({ selection, itemOf, tasksIn, single }: Options) {
  const ids = useStore(selection.store, (s) => s.ids);
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { confirm, element } = useConfirm();

  const items = React.useMemo(
    () => [...ids].map(itemOf).filter((i): i is BulkTask => i !== null),
    [ids, itemOf],
  );
  const only = items.length === 1 ? (items[0] as BulkTask) : null;
  const kind = completeOrReopen(items.map((i) => i.task));

  const allowed = React.useMemo(() => {
    const movable = planBulk('status', items, { pid }).change;
    const oneProject = new Set(items.map((i) => i.task.projectId)).size <= 1;
    return {
      status: oneProject && movable.length > 0,
      /** Hidden only because the tasks are from several projects: More says so. */
      mixed: !oneProject && movable.length > 0,
      complete:
        items.length === 1
          ? movable.length > 0 && movable[0]?.task.kind !== 'mirror'
          : planBulk(kind, items, { pid }).change.length > 0,
    };
  }, [items, pid, kind]);

  /** Statuses at least one ticked task can go to (a Linked task follows its original). */
  const statuses = React.useMemo<Column[]>(() => {
    const project = items[0]?.project;
    if (!allowed.status || !project) return [];
    return sortColumns(project.columns).filter((c) => {
      const plan = planBulk('status', items, { pid, columnId: c.id });
      return plan.change.length + plan.same.length > 0;
    });
  }, [items, pid, allowed.status]);
  const current = items.every((i) => i.task.columnId === items[0]?.task.columnId)
    ? (items[0]?.task.columnId ?? null)
    : null;

  const run = (action: BulkAction, columnId: string | null) => {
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
    const lines = askLines(plan);
    if (lines.length === 0) {
      start();
      return;
    }
    confirm({
      title: askTitle(action, plan.change.length, items.length, plan.skipped.length > 0),
      description: lines.join('\n'),
      confirmLabel: action === 'status' ? BKS.ask.statusConfirm : BKS[action],
      cancelLabel: BKS.ask.cancel,
      destructive: false,
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: start,
    });
  };

  return {
    count: ids.size,
    only,
    kind,
    allowed,
    statuses,
    current,
    complete: () => (only ? single.complete(only.task, selection.stop) : run(kind, null)),
    changeStatus: (columnId: string) =>
      only ? single.move(only.task, columnId, selection.stop) : run('status', columnId),
    element,
  };
}
