import * as React from 'react';
import { View } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { taskDueMs } from '@/data/dates';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import type { CardAction } from '@/features/board/components/board-view';
import { CalendarView, type CalendarTaskLookup } from '@/features/board/components/calendar-view';
import { rescheduleTo } from '@/features/board/domain/calendar';
import { cardInfo, type CardContext, type CardInfo } from '@/features/board/domain/card';
import { DateSheet, type DateSheetHandle } from '@/features/tasks/components/date-sheet';
import { setDate } from '@/features/tasks/data/task-actions';
import type { PeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { useStableCallback } from '@/hooks/use-stable-callback';

import { myTasksStrings as M } from '../strings';
import { cardContext, useCardExtras } from './card-context';
import { useWorkRights } from './use-work-rights';

type MyTasksCalendarProps = {
  /** In the order of the List; a day has its own order. */
  tasks: readonly TaskDoc[];
  projectsById: ReadonlyMap<string, ProjectDoc>;
  /** Projects where I only have single tasks: no role there. */
  taskOnly: ReadonlySet<string>;
  pinned: ReadonlySet<string>;
  directory: PeopleDirectory;
  pid: string | null;
  nowMs: number;
  /** No task to show: said under the month, which stays. */
  noResults: React.ReactNode | null;
  onOpen(task: TaskDoc): void;
  /** Held or right-clicked: the menu with "Change due date". */
  onMenu(task: TaskDoc): void;
  onAddTask(dayKey: string): void;
  onSelectDay(dayKey: string): void;
};

/**
 * My Tasks as a Calendar (KD-68): a project's Calendar, with the project on each row. A row can be
 * dragged to another day where I may work on that task. It reads no tasks of its own.
 */
export function MyTasksCalendar({
  tasks,
  projectsById,
  taskOnly,
  pinned,
  directory,
  pid,
  nowMs,
  noResults,
  onOpen,
  onMenu,
  onAddTask,
  onSelectDay,
}: MyTasksCalendarProps) {
  const extras = useCardExtras({ pinned, directory, nowMs });
  // Worked out for the rows that are drawn, and kept until something changes.
  const rows = React.useMemo(() => {
    const contexts = new Map<string, CardContext>();
    const infos = new WeakMap<TaskDoc, CardInfo>();
    const unknown = { name: M.board.unknownProject };
    const infoOf = (task: TaskDoc) => {
      const known = infos.get(task);
      if (known) return known;
      const id = task.projectId;
      const ctx = contexts.get(id) ?? cardContext(projectsById.get(id) ?? null, extras);
      contexts.set(id, ctx);
      const info = cardInfo(task, ctx);
      infos.set(task, info);
      return info;
    };
    const projectOf = ({ projectId }: TaskDoc) => {
      const project = projectsById.get(projectId);
      return project?.name ? project : unknown;
    };
    return { infoOf, projectOf };
  }, [projectsById, extras]);

  // My role is read only in projects with a row on screen that needs it.
  const { canWork, needsRole, roleReaders } = useWorkRights({ projectsById, taskOnly, pid });
  const [asked, setAsked] = React.useState<ReadonlySet<string>>(new Set());
  const onShown = useStableCallback((task: TaskDoc) => {
    if (needsRole(task))
      setAsked((ids) => (ids.has(task.projectId) ? ids : new Set(ids).add(task.projectId)));
  });
  const lookup: CalendarTaskLookup = { ...rows, canMove: canWork, onShown };

  const onAction = useStableCallback((task: TaskDoc, action: CardAction) =>
    action.kind === 'open' ? onOpen(task) : onMenu(task),
  );

  return (
    <View testID={TestIds.myTasksList.calendar} className="flex-1">
      <CalendarView
        tasks={tasks}
        lookup={lookup}
        // "Add task" goes to my Personal project, like "+".
        canEdit
        noResults={noResults}
        nowMs={nowMs}
        onAction={onAction}
        onReschedule={(task, day) => {
          const next = rescheduleTo(task, day);
          setDate(task, 'due', next.dueAt, next.dueHasTime, taskDueMs(task));
        }}
        onAddTask={onAddTask}
        onSelectDay={onSelectDay}
      />
      {roleReaders(asked)}
    </View>
  );
}

/** "Change due date" in the menu of a row: the way without dragging. */
export function useChangeDue() {
  const sheet = React.useRef<DateSheetHandle>(null);
  const changed = React.useRef<TaskDoc | null>(null);
  const open = (task: TaskDoc, canEdit: boolean) => {
    changed.current = task;
    sheet.current?.present({
      kind: 'due',
      valueMs: taskDueMs(task),
      hasTime: task.dueHasTime === true,
      repeats: !!task.recurrence,
      // KD-77: only an Owner or Member may stop the repeat, which removing the date does.
      keepDate: !!task.recurrence && !canEdit,
    });
  };
  const element = (
    <DateSheet
      ref={sheet}
      onApply={(kind, valueMs, hasTime) => {
        const task = changed.current;
        if (task) setDate(task, kind, valueMs, hasTime, taskDueMs(task));
      }}
    />
  );
  return { open, element };
}
