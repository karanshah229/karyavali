import * as React from 'react';

import { planBulkMove, shortTaskId } from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { moveTaskToProject, type ProjectDoc, type TaskDoc } from '@/data';
import { ProjectPickerSheet } from '@/features/board/components/project-picker-sheet';
import { moveLines } from '@/features/board/domain/m3-flows';
import { LS } from '@/features/board/m3-strings';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { fmt, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { askLines } from './use-bulk-run';
import { movingText } from '../components/bulk-jobs-host';
import { jobToastId, forgetJob, startMoveJob } from '../data/bulk-jobs';
import { bulkMoveLines } from '../domain/move-lines';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

type Options = {
  items: readonly BulkTask[];
  selection: Selection;
  tasksIn(projectId: string): readonly TaskDoc[];
};

/**
 * Move the ticked tasks to another project (KD-62): pick the project, read what changes, Move. One
 * task moves as from its own page; more are a job of the server, whose progress `BulkJobsHost`
 * shows. Tasks of one project at a time.
 */
export function useBulkMove({ items, selection, tasksIn }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const [open, setOpen] = React.useState(false);
  const { confirm, element } = useConfirm();
  const plan = React.useMemo(() => planBulkMove(items, { pid }), [items, pid]);
  const oneProject = new Set(items.map((i) => i.task.projectId)).size === 1;
  const allowed = oneProject && plan.change.length > 0;
  const first = allowed ? plan.change[0] : undefined;
  const source = first?.project ?? null;
  const directory = usePersonDirectory(
    React.useMemo(
      () => (open ? [...new Set(items.flatMap((i) => i.task.assigneeIds))] : []),
      [items, open],
    ),
  );
  const nameOf = (id: string) => directory.get(id).name;

  const moveOne = async (task: TaskDoc, target: ProjectDoc) => {
    selection.stop();
    const id = `move-${task.projectId}-${task.id}`;
    toast(fmt(LS.move.moving, { project: target.name }), { id, duration: Infinity });
    const out = await moveTaskToProject({
      projectId: task.projectId,
      taskId: task.id,
      toProjectId: target.id,
    });
    if (out.ok) toast(fmt(LS.move.movedTo, { project: target.name }), { id, duration: 4000 });
    else
      toast(LS.move.failed, {
        id,
        duration: Infinity,
        action: { label: LS.move.retry, onClick: () => void moveOne(task, target) },
      });
  };

  const moveMany = async (tasks: readonly TaskDoc[], target: ProjectDoc) => {
    const from = tasks[0]?.projectId;
    if (!from) return;
    selection.stop();
    let jobId = '';
    const out = await startMoveJob(
      {
        projectId: from,
        toProjectId: target.id,
        taskIds: tasks.map((t) => t.id),
        onTryAgain: selection.select,
      },
      (id) => {
        jobId = id;
        toast(movingText({ done: 0, failed: 0, total: tasks.length, toProjectName: target.name }), {
          id: jobToastId(id),
          duration: Infinity,
        });
      },
    );
    if (out.ok) return;
    forgetJob(jobId);
    toast(out.network ? BKS.moveJob.offline : BKS.moveJob.notStarted, {
      id: jobToastId(jobId),
      duration: 6000,
    });
  };

  const ask = (target: ProjectDoc) => {
    if (!first || !source) return;
    const tasks = tasksIn(source.id);
    const only = items.length === 1 ? first.task : null;
    const parent = only?.parentId ? tasks.find((t) => t.id === only.parentId) : null;
    const { title, lines } = only
      ? moveLines({
          task: only,
          sourceTags: source.tags,
          sourceFieldDefs: source.fieldDefs,
          target,
          subtaskCount:
            tasks.filter((t) => !t.deletedAt && (t.ancestorIds ?? []).includes(only.id)).length ||
            (only.subtaskCount ?? 0),
          parentShortId: parent ? shortTaskId(source.key, parent.number) : null,
          nameOf,
        })
      : bulkMoveLines({ plan, source, target, tasks, nameOf });
    confirm({
      title,
      description: [...lines, ...askLines(plan), ...(only ? [] : [BKS.moveJob.background])].join(
        '\n',
      ),
      confirmLabel: BKS.moveJob.confirm,
      cancelLabel: BKS.ask.cancel,
      destructive: false,
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: () =>
        void (only
          ? moveOne(only, target)
          : moveMany(
              plan.change.map((i) => i.task),
              target,
            )),
    });
  };

  const M = BKS.moveJob;
  return {
    allowed,
    pick: () => setOpen(true),
    element: (
      <>
        {first ? (
          <ProjectPickerSheet
            open={open}
            mode="move"
            task={first.task}
            taskProject={source}
            shortId={source ? shortTaskId(source.key, first.task.number) : null}
            many={
              items.length > 1
                ? {
                    about: plural(plan.change.length, { one: first.task.title, other: M.about }),
                    current: M.current,
                    offline: M.offline,
                    footnote: M.footnote,
                  }
                : undefined
            }
            onClose={() => setOpen(false)}
            onPickMove={ask}
          />
        ) : null}
        {element}
      </>
    ),
  };
}
