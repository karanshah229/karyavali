import * as React from 'react';

import { planBulkAdd, shortTaskId } from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import { useProjects, type ProjectDoc } from '@/data';
import { useLinkedWarning } from '@/features/board/components/linked-warning';
import { ProjectPickerSheet } from '@/features/board/components/project-picker-sheet';
import { LS } from '@/features/board/m3-strings';
import { fmt, formatNumber, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { askLines } from './use-bulk-run';
import { launchJob } from '../data/launch-job';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

/**
 * Show the ticked tasks in another project (KD-63). One task as from its own page, offline too;
 * more are a job of the server. The privacy alert (T18) is the same one, once per account. When
 * some can't be shown it says so first.
 */
export function useBulkLink({
  items,
  selection,
}: {
  items: readonly BulkTask[];
  selection: Selection;
}) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { data: projects } = useProjects();
  const [open, setOpen] = React.useState(false);
  const added = React.useRef(false);
  const { confirm, element } = useConfirm();
  const warning = useLinkedWarning();
  const plan = React.useMemo(() => planBulkAdd('link', items, { pid }), [items, pid]);
  const first = plan.change[0];
  const own = new Set(plan.change.map((i) => i.task.projectId)).size === 1 ? first : undefined;
  const ownId = own?.task.projectId ?? null;
  const allowed = !!first && projects.some((p) => !p.archived && p.id !== ownId);
  const W = BKS.linkJob;

  const start = (tasks: readonly BulkTask[], target: ProjectDoc) =>
    warning.confirm(
      target,
      () =>
        void launchJob(
          {
            action: 'link',
            toProjectId: target.id,
            tasks: tasks.map((i) => ({ projectId: i.task.projectId, taskId: i.task.id })),
          },
          { total: tasks.length, target, selection },
        ),
      { title: W.warningTitle, body: W.warningBody },
    );

  const ask = (target: ProjectDoc) => {
    const tasks = plan.change.filter((i) => i.task.projectId !== target.id);
    const here = plan.change.length - tasks.length;
    if (here === 0 && plan.skipped.length === 0) return start(tasks, target);
    const project = target.name;
    confirm({
      title: fmt(W.title, {
        n: formatNumber(tasks.length),
        m: formatNumber(items.length),
        project,
      }),
      description: [
        ...(here > 0 ? [plural(here, { one: W.hereOne, other: W.here }, { project })] : []),
        ...askLines(plan),
      ].join('\n'),
      confirmLabel: W.confirm,
      cancelLabel: BKS.ask.cancel,
      destructive: false,
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: () => start(tasks, target),
    });
  };

  const many = items.length > 1;
  return {
    allowed,
    pick: () => {
      added.current = false;
      setOpen(true);
    },
    element: (
      <>
        {first ? (
          <ProjectPickerSheet
            open={open}
            mode={many ? 'move' : 'add'}
            task={first.task}
            taskProject={first.project}
            shortId={first.project ? shortTaskId(first.project.key, first.task.number) : null}
            many={
              many
                ? {
                    about: plural(plan.change.length, {
                      one: first.task.title,
                      other: BKS.job.about,
                    }),
                    offline: W.offline,
                    footnote: W.footnote,
                    show: { title: LS.menu.showIn, help: W.help, own: ownId },
                  }
                : undefined
            }
            onClose={() => {
              setOpen(false);
              if (added.current) selection.stop();
            }}
            onAdded={() => {
              added.current = true;
            }}
            onPickMove={ask}
          />
        ) : null}
        {element}
        {warning.element}
      </>
    ),
  };
}
