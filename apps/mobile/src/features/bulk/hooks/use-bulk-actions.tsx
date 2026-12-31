import * as React from 'react';
import { useStore } from 'zustand';

import {
  archiveOrUnarchive,
  completeOrReopen,
  planBulk,
  sortColumns,
  type Column,
} from '@karyavali/shared';

import type { TaskDoc } from '@/data';
import { useAuthStore } from '@/stores/auth';

import { useBulkCopy } from './use-bulk-copy';
import { useBulkExport } from './use-bulk-export';
import { useBulkFields } from './use-bulk-fields';
import { useBulkLink } from './use-bulk-link';
import { useBulkMove } from './use-bulk-move';
import { useBulkNudge } from './use-bulk-nudge';
import { useBulkPeople } from './use-bulk-people';
import { useBulkRun } from './use-bulk-run';
import { useBulkShare } from './use-bulk-share';

import type { BulkTask } from '../data/bulk-write';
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

/**
 * What the ticked tasks allow, and doing it (KD-48). One ticked task goes through the same path as
 * its menu does (ordinary notification, the same questions); two or more become one bulk change.
 * An action is there when at least one ticked task allows it.
 */
export function useBulkActions({ selection, itemOf, tasksIn, single }: Options) {
  const ids = useStore(selection.store, (s) => s.ids);
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { run, element } = useBulkRun({ selection, tasksIn });
  const people = useBulkPeople({ run, stop: selection.stop });
  const fields = useBulkFields({ run, stop: selection.stop });

  const items = React.useMemo(
    () => [...ids].map(itemOf).filter((i): i is BulkTask => i !== null),
    [ids, itemOf],
  );
  const nudge = useBulkNudge({ items, stop: selection.stop });
  const share = useBulkShare({ items, stop: selection.stop });
  const move = useBulkMove({ items, selection, tasksIn });
  const copy = useBulkCopy({ items, selection, tasksIn });
  const link = useBulkLink({ items, selection });
  const file = useBulkExport({ items, selection });
  const only = items.length === 1 ? (items[0] as BulkTask) : null;
  const kind = completeOrReopen(items.map((i) => i.task));
  const archiveKind = archiveOrUnarchive(items.map((i) => i.task));

  const allowed = React.useMemo(() => {
    const movable = planBulk('status', items, { pid }).change;
    const oneProject = new Set(items.map((i) => i.task.projectId)).size <= 1;
    const editable = planBulk('priority', items, { pid }).change.length > 0;
    return {
      status: oneProject && movable.length > 0,
      /** Hidden only because the tasks are from several projects: More says so. */
      mixed: !oneProject && movable.length > 0,
      complete:
        items.length === 1
          ? movable.length > 0 && movable[0]?.task.kind !== 'mirror'
          : planBulk(kind, items, { pid }).change.length > 0,
      assign: planBulk('assign', items, { pid }).change.length > 0,
      // One ticked task: Assign shows its people, ticked, to add or take off.
      unassign: items.length > 1 && planBulk('unassign', items, { pid }).change.length > 0,
      unassignMe: planBulk('unassign_me', items, { pid }).change.length > 0,
      // Not for repeating tasks (KD-86).
      due: planBulk('due', items, { pid }).change.length > 0,
      priority: editable,
      tags: oneProject && editable,
      // One ticked task has these from its own menu.
      pin: items.length > 1,
      archive: items.length > 1 && planBulk(archiveKind, items, { pid }).change.length > 0,
      delete: items.length > 1 && planBulk('delete', items, { pid }).change.length > 0,
    };
  }, [items, pid, kind, archiveKind]);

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

  return {
    count: ids.size,
    only,
    kind,
    archiveKind,
    allowed: {
      ...allowed,
      nudge: nudge.allowed,
      share: share.allowed,
      move: move.allowed,
      copy: copy.allowed,
      link: link.allowed,
      export: file.allowed,
    },
    statuses,
    current,
    complete: () => (only ? single.complete(only.task, selection.stop) : run(kind, items)),
    changeStatus: (columnId: string) =>
      only ? single.move(only.task, columnId, selection.stop) : run('status', items, { columnId }),
    assign: () => (only ? people.pickForOne(only) : people.pick(items)),
    nudge: nudge.nudge,
    share: share.open,
    move: move.pick,
    copy: copy.open,
    link: link.pick,
    export: file.open,
    unassign: () => people.pickToRemove(items),
    unassignMe: () => (only ? people.leaveOne(only) : run('unassign_me', items)),
    due: () => fields.due(items),
    priority: () => fields.priority(items),
    tags: () => fields.tags(items),
    pinKind: fields.pinKind(items),
    pin: () => fields.pin(items),
    archive: () => run(archiveKind, items),
    remove: () => run('delete', items),
    element: (
      <>
        {element}
        {people.element}
        {fields.element}
        {nudge.element}
        {share.element}
        {move.element}
        {copy.element}
        {link.element}
        {file.element}
      </>
    ),
  };
}
