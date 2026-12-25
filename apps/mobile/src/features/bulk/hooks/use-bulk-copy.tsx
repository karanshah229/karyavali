import * as React from 'react';

import { planBulkAdd } from '@karyavali/shared';

import type { TaskDoc } from '@/data';
import { CopySheet } from '@/features/board/components/copy-sheet';
import { taskHref } from '@/features/board/navigation';
import { useRouter } from '@/hooks/use-router';
import { useAuthStore } from '@/stores/auth';

import { BulkCopySheet } from '../components/bulk-copy-sheet';
import { launchJob } from '../data/launch-job';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

type Options = {
  items: readonly BulkTask[];
  selection: Selection;
  tasksIn(projectId: string): readonly TaskDoc[];
};

/**
 * Make a copy of the ticked tasks (KD-63), of any projects. One task as from its own page, offline
 * too; more are a job of the server, whose progress `BulkJobsHost` shows.
 */
export function useBulkCopy({ items, selection, tasksIn }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const plan = React.useMemo(() => planBulkAdd('copy', items, { pid }), [items, pid]);
  const only = items.length === 1 ? plan.change[0] : undefined;
  const close = () => setOpen(false);
  return {
    allowed: plan.change.length > 0,
    open: () => setOpen(true),
    element: only ? (
      <CopySheet
        open={open}
        task={only.task}
        taskProject={only.project}
        canEditHere={only.role === 'owner' || only.role === 'member'}
        taskOnly={only.role === null}
        onClose={close}
        onCopied={(c) => {
          selection.stop();
          router.push(taskHref(c.projectId, c.taskId));
        }}
      />
    ) : plan.change.length > 0 ? (
      <BulkCopySheet
        open={open}
        items={items}
        pid={pid}
        tasksIn={tasksIn}
        onClose={close}
        onCopy={(tasks, target, copy) =>
          void launchJob(
            {
              action: 'copy',
              toProjectId: target.id,
              tasks: tasks.map((i) => ({ projectId: i.task.projectId, taskId: i.task.id })),
              copy,
            },
            { total: tasks.length, target, selection },
          )
        }
      />
    ) : null,
  };
}
