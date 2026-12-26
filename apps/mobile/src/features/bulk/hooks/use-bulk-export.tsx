import * as React from 'react';

import { planBulkExport } from '@karyavali/shared';

import { ExportSheet } from '@/features/import-export/components/export-sheet';
import { useAuthStore } from '@/stores/auth';

import { askLines } from './use-bulk-run';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

/**
 * Export the ticked tasks (KD-64), of any projects, for everyone who can see them: P12 with the
 * tasks in place of a project. The tasks stay ticked until a file was made and the sheet is closed.
 */
export function useBulkExport({
  items,
  selection,
}: {
  items: readonly BulkTask[];
  selection: Selection;
}) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const [open, setOpen] = React.useState(false);
  const made = React.useRef(false);
  const plan = React.useMemo(() => planBulkExport(items, { pid }), [items, pid]);
  const selected = React.useMemo(
    () => ({
      tasks: plan.change.map(({ task }) => ({ projectId: task.projectId, taskId: task.id })),
      personIds: plan.change.flatMap(({ task, project }) => [
        ...task.assigneeIds,
        ...(task.creatorId ? [task.creatorId] : []),
        ...(project?.memberIds ?? []),
      ]),
      notes: askLines(plan),
    }),
    [plan],
  );
  return {
    allowed: plan.change.length > 0,
    open: () => {
      made.current = false;
      setOpen(true);
    },
    element: (
      <ExportSheet
        open={open}
        selected={selected}
        onReady={() => {
          made.current = true;
        }}
        onClose={() => {
          setOpen(false);
          if (made.current) selection.stop();
        }}
      />
    ),
  };
}
