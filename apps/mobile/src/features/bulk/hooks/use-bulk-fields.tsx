import * as React from 'react';

import {
  planBulk,
  type BulkAction,
  type BulkFields,
  type Priority,
  type Role,
} from '@karyavali/shared';

import { runAfterSheetsClose } from '@/components/ui/sheet';
import { createTag, taskDueMs, usePinLookup } from '@/data';
import { localDayKey } from '@/data/dates';
import { DateSheet, type DateSheetHandle } from '@/features/tasks/components/date-sheet';
import type { MenuHandle } from '@/features/tasks/components/option-menu';
import { PriorityMenu } from '@/features/tasks/components/priority-menu';
import { TagSheet, type TagSheetHandle } from '@/features/tasks/components/tag-sheet';
import * as taskActions from '@/features/tasks/data/task-actions';
import { dateOnly } from '@/features/tasks/domain/dates';
import { fmt, formatNumber } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { MoveDaysSheet } from '../components/move-days-sheet';
import { pinMany } from '../data/bulk-pins';
import { BKS } from '../strings';

import type { useBulkRun } from './use-bulk-run';
import type { BulkTask } from '../data/bulk-write';

type Options = {
  run: ReturnType<typeof useBulkRun>['run'];
  /** Stops selecting. */
  stop(): void;
};

/** The value all of them share; `undefined` when they differ. */
function shared<T>(items: readonly BulkTask[], of: (item: BulkTask) => T): T | undefined {
  const [first, ...rest] = items.map(of);
  return rest.every((v) => v === first) ? first : undefined;
}
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
};
const NO_TAGS = {};
const isEditor = (role: Role | null | undefined) => role === 'owner' || role === 'member';
const keyOf = ({ task }: BulkTask) => `${task.projectId}/${task.id}`;

/**
 * Due date, Priority, Tags and Pin for the ticked tasks (KD-60), with the pickers of a single task.
 * One ticked task is saved as from its own page; two or more are one bulk change.
 */
export function useBulkFields({ run, stop }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { pins, tasks: pinned } = usePinLookup();
  const dateSheet = React.useRef<DateSheetHandle>(null);
  const priorityMenu = React.useRef<MenuHandle>(null);
  const tagSheet = React.useRef<TagSheetHandle>(null);
  const [items, setItems] = React.useState<readonly BulkTask[]>([]);
  const [moving, setMoving] = React.useState(false);
  const first = items[0] ?? null;
  const one = items.length === 1 ? first : null;

  // The pickers read `items` when they show: open them once it has changed.
  const next = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    next.current?.();
    next.current = null;
  }, [items]);
  const openWith = (list: readonly BulkTask[], present: () => void) => {
    next.current = present;
    setItems([...list]);
  };

  /** The tasks this could change: what the pickers show is about these. */
  const changeable = (action: BulkAction, list: readonly BulkTask[]) =>
    planBulk(action, list, { pid }).change;
  /** Its question, if any, comes once the sheet is gone. */
  const save = (action: BulkAction, fields: BulkFields) =>
    runAfterSheetsClose(() => run(action, items, { fields }));
  const saveOne = (write: () => void) => {
    write();
    runAfterSheetsClose(stop);
  };

  const due = (list: readonly BulkTask[]) =>
    openWith(list, () => {
      const [task] = list.map((i) => i.task);
      if (!task) return;
      if (list.length === 1) {
        dateSheet.current?.present({
          kind: 'due',
          valueMs: taskDueMs(task),
          hasTime: task.dueHasTime === true,
          repeats: !!task.recurrence,
          keepDate: !!task.recurrence && !isEditor(list[0]?.role),
        });
        return;
      }
      const change = changeable('due', list);
      dateSheet.current?.present({
        kind: 'due',
        // "Done" saves what the sheet shows, so it starts on a day: theirs, or today.
        valueMs: shared(change, (i) => dayOf(i.task)) ?? dateOnly(Date.now()),
        hasTime: false,
        several: {
          // Nothing to move when none has a date.
          move: change.some((i) => dayOf(i.task) !== null)
            ? { label: BKS.moveDays, onPress: () => setMoving(true) }
            : null,
          note: change.some((i) => i.task.dueHasTime === true) ? BKS.keepTime : null,
        },
      });
    });
  const dayOf = (task: BulkTask['task']) => {
    const ms = taskDueMs(task);
    return ms === null ? null : dateOnly(ms);
  };

  const onDate = (valueMs: number | null, hasTime: boolean) => {
    if (one) {
      const { task } = one;
      saveOne(() => taskActions.setDate(task, 'due', valueMs, hasTime, taskDueMs(task)));
      return;
    }
    save('due', {
      due:
        valueMs === null
          ? { kind: 'clear' }
          : { kind: 'day', day: localDayKey(valueMs), time: hasTime ? hhmm(valueMs) : null },
    });
  };

  const priority = (list: readonly BulkTask[]) =>
    openWith(list, () => priorityMenu.current?.present());
  const onPriority = (value: Priority | null) => {
    if (one) saveOne(() => taskActions.setPriority(one.task, value));
    else save('priority', { priority: value });
  };

  const tags = (list: readonly BulkTask[]) =>
    openWith(list, () => {
      if (list.length === 1) {
        tagSheet.current?.present(list[0]?.task.tagIds ?? []);
        return;
      }
      const change = changeable('tags', list);
      const counts = new Map<string, number>();
      for (const { task } of change)
        for (const id of new Set(task.tagIds ?? [])) counts.set(id, (counts.get(id) ?? 0) + 1);
      const total = change.length;
      tagSheet.current?.presentSeveral({
        counts,
        total,
        label: (n) => fmt(BKS.tagOn, { n: formatNumber(n), m: formatNumber(total) }),
      });
    });

  const pinKind = (list: readonly BulkTask[]): 'pin' | 'unpin' =>
    list.length > 0 && list.every((i) => pinned.has(keyOf(i))) ? 'unpin' : 'pin';
  const pin = (list: readonly BulkTask[]) => {
    const on = pinKind(list) === 'pin';
    pinMany(
      list.filter((i) => pinned.has(keyOf(i)) !== on).map((i) => i.task),
      on,
      pins,
    );
    stop();
  };

  const project = first?.project ?? null;
  return {
    due,
    priority,
    tags,
    pinKind,
    pin,
    element: (
      <>
        <DateSheet
          ref={dateSheet}
          onApply={(_kind, valueMs, hasTime) => onDate(valueMs, hasTime)}
        />
        <MoveDaysSheet
          open={moving}
          onClose={() => setMoving(false)}
          onDone={(days) => {
            setMoving(false);
            save('due', { due: { kind: 'move', days } });
          }}
        />
        <PriorityMenu
          ref={priorityMenu}
          value={
            first
              ? shared(changeable('priority', items), (i) => i.task.priority ?? null)
              : undefined
          }
          onSelect={onPriority}
        />
        <TagSheet
          ref={tagSheet}
          tags={project?.tags ?? NO_TAGS}
          canCreate={project !== null && isEditor(first?.role)}
          onCreate={(name, color) => (project ? createTag(project, { name, color }) : '')}
          onApply={(ids) => {
            if (one) saveOne(() => taskActions.setTags(one.task, project, ids));
          }}
          onApplySeveral={(change) => save('tags', { tags: change })}
        />
      </>
    ),
  };
}
