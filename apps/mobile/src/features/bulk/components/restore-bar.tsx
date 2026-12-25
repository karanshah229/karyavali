import { RotateCcw } from 'lucide-react-native';
import * as React from 'react';
import { useStore } from 'zustand';

import { planBulk } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { useAuthStore } from '@/stores/auth';

import { SelectionBar } from './selection-bar';
import { useBulkRun } from '../hooks/use-bulk-run';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

const SLOTS = { normal: 1, wide: 1 };
const NO_TASKS = (): readonly TaskDoc[] => [];

/**
 * The selection bar of Archived tasks and Deleted tasks (KD-58): one action, Restore. It asks only
 * when some tasks would be skipped.
 */
export function RestoreBar({
  selection,
  itemOf,
  from,
  onRestoreOne,
  className,
}: {
  selection: Selection;
  itemOf(key: string): BulkTask | null;
  from: 'archived' | 'deleted';
  /** One ticked task: what its own Restore button does. */
  onRestoreOne(task: TaskDoc): void;
  className?: string;
}) {
  const action = from === 'archived' ? 'unarchive' : 'restore';
  const pid = useAuthStore((s) => s.pid) ?? '';
  const ids = useStore(selection.store, (s) => s.ids);
  const { run, element } = useBulkRun({ selection, tasksIn: NO_TASKS });
  const items = React.useMemo(
    () => [...ids].map(itemOf).filter((i): i is BulkTask => i !== null),
    [ids, itemOf],
  );
  const allowed = items.length === 0 || planBulk(action, items, { pid }).change.length > 0;
  const restore = () => {
    const only = items.length === 1 ? items[0] : undefined;
    if (!only) return run(action, items);
    onRestoreOne(only.task);
    selection.stop();
  };
  return (
    <>
      <SelectionBar
        selection={selection}
        count={ids.size}
        actions={
          allowed
            ? [
                {
                  key: 'restore',
                  label: BKS.restore,
                  icon: RotateCcw,
                  testID: TestIds.bulk.restore,
                  onPress: restore,
                },
              ]
            : []
        }
        slots={SLOTS}
        className={className}
      />
      {element}
    </>
  );
}
