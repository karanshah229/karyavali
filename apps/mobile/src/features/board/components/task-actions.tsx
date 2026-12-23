import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  CircleCheck,
  ExternalLink,
  Layers,
  ListX,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { sortColumns } from '@karyavali/shared';

import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import {
  archiveTask,
  moveTask,
  orderAtEnd,
  placeLinkedTask,
  removeLinkedTask,
  setLinkedArchived,
  orderAtIndex,
  pinTask,
  setStatus,
  softDeleteTask,
  toggleComplete,
  unpinTask,
  type Pin as PinDoc,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import type { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import type { BlockerInfo } from '@/features/tasks/domain/collab-text';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';

import { canWorkOn, menuNote } from '../domain/card';
import { allowedColumnIds, canSeeOriginalByMembership, followsStatusTitle } from '../domain/linked';
import { LS } from '../m3-strings';
import { taskHref } from '../navigation';
import { BS } from '../strings';

import type { CardAction } from './board-view';

type Options = {
  project: ProjectDoc | null;
  /** Live tasks of the project (for order keys, subtask counts). */
  tasks: readonly TaskDoc[];
  /** Visible order of each status (for Move up / Move down). */
  visible: ReadonlyMap<string, readonly TaskDoc[]>;
  pins: PinDoc[];
  pinned: ReadonlySet<string>;
  canEdit: boolean;
  manual: boolean;
  /** M2: assigned Viewers get "Move to" and "Complete" on their own cards (F3 variant). */
  viewerId?: string | null;
  /** M2: completing paths ask first when blocked / Everyone completes (T13). */
  completion?: ReturnType<typeof useTaskCompletion>;
  resolveBlocker?: (taskId: string) => BlockerInfo | null;
  /** M3: projects I am a member of ("Open original" on Linked tasks). */
  myProjectIds?: ReadonlySet<string>;
  /** M3 J15: adds "Change due date" to the menu of ordinary tasks (editors). */
  onChangeDue?: (task: TaskDoc) => void;
};

/**
 * Card / row actions (ux-spec F3, §9.1, §17): context menu (Open, Move to, Complete, Pin,
 * Archive, Delete), the Move to status picker grouped by type (the WCAG 2.5.7 alternative to
 * drag), the delete confirmation, and screen-reader custom actions. Returns the element to render
 * and the action handler.
 */
export function useTaskActions({
  project,
  tasks,
  visible,
  pins,
  pinned,
  canEdit,
  manual,
  viewerId,
  completion,
  resolveBlocker,
  myProjectIds,
  onChangeDue,
}: Options) {
  const canWork = (t: TaskDoc) => canWorkOn(t, project, canEdit, viewerId ?? null);
  const router = useRouter();
  const [menuTask, setMenuTask] = React.useState<TaskDoc | null>(null);
  const [moveTaskState, setMoveTask] = React.useState<TaskDoc | null>(null);
  const [deleteTask, setDeleteTask] = React.useState<TaskDoc | null>(null);
  const [removeLinked, setRemoveLinked] = React.useState<TaskDoc | null>(null);
  const { confirm, element: confirmElement } = useConfirm();
  const isLinked = (t: TaskDoc) => t.kind === 'mirror';
  const canSeeOriginal = (t: TaskDoc) =>
    isLinked(t) && canSeeOriginalByMembership(t, myProjectIds ?? new Set());

  const inColumn = React.useCallback(
    (columnId: string, exceptId?: string) =>
      tasks.filter((t) => t.columnId === columnId && t.id !== exceptId),
    [tasks],
  );

  const announceMove = (columnId: string) => {
    const name = project?.columns.find((c) => c.id === columnId)?.name;
    if (name) AccessibilityInfo.announceForAccessibility(fmt(BS.card.moved, { status: name }));
  };

  const shift = (task: TaskDoc, delta: -1 | 1) => {
    if (!project) return;
    const list = (visible.get(task.columnId) ?? []).filter((t) => t.id !== task.id);
    const current = (visible.get(task.columnId) ?? []).findIndex((t) => t.id === task.id);
    const index = Math.max(0, Math.min(current + delta, list.length));
    moveTask(project, task, task.columnId, orderAtIndex(list, index));
  };

  const handle = (task: TaskDoc, action: CardAction) => {
    if (!project) return;
    switch (action.kind) {
      case 'open':
        router.push(taskHref(task.projectId, task.id));
        break;
      case 'menu':
        setMenuTask(task);
        break;
      case 'move': {
        if (!canWork(task)) break;
        if (isLinked(task)) {
          // Linked task: placement only, in statuses the original's type allows (12A.6).
          const allowed = allowedColumnIds(project.columns, task) ?? [];
          if (!allowed.includes(action.columnId) || action.columnId === task.columnId) break;
          placeLinkedTask(
            project,
            task,
            action.columnId,
            orderAtEnd(inColumn(action.columnId, task.id)),
          );
          announceMove(action.columnId);
          break;
        }
        const write = () => {
          setStatus(project, task, action.columnId, inColumn(action.columnId, task.id), !canEdit);
          announceMove(action.columnId);
        };
        if (completion)
          completion.moveTo(project, task, action.columnId, { write, resolveBlocker });
        else write();
        break;
      }
      case 'complete': {
        if (!canWork(task) || isLinked(task)) break;
        const target =
          task.statusCategory === 'done'
            ? project.columns.find((c) => c.category === 'open')
            : project.columns.find((c) => c.category === 'done');
        const targetTasks = target ? inColumn(target.id, task.id) : [];
        if (completion)
          completion.toggle(project, task, {
            onlyOwnCompletion: !canEdit,
            targetTasks,
            resolveBlocker,
          });
        else toggleComplete(project, task, targetTasks);
        if (target) announceMove(target.id);
        break;
      }
      case 'original':
        if (task.source) router.push(taskHref(task.source.projectId, task.source.taskId));
        break;
      case 'up':
        shift(task, -1);
        break;
      case 'down':
        shift(task, 1);
        break;
    }
  };

  const descendants = (taskId: string) =>
    tasks.filter((t) => t.ancestorIds?.includes(taskId) || t.parentId === taskId).length;

  // D15: Archive asks first.
  const askArchive = (run: () => void) =>
    confirm({
      title: BS.archiveTask.title,
      description: BS.archiveTask.body,
      confirmLabel: BS.archiveTask.confirm,
      confirmTestID: TestIds.taskMenu.archiveConfirm,
      onConfirm: run,
    });

  const menuActions: SheetAction[] = [];
  if (menuTask && project && isLinked(menuTask)) {
    // 12A.6 context menu: Open, Move to, Open original, Pin, Archive, Remove from {project}.
    const t = menuTask;
    const isPinned = pinned.has(`${t.projectId}/${t.id}`);
    menuActions.push({
      key: 'open',
      label: BS.card.open,
      icon: ExternalLink,
      testID: TestIds.taskMenu.open,
      onPress: () => handle(t, { kind: 'open' }),
    });
    if (canEdit)
      menuActions.push({
        key: 'move',
        label: BS.card.moveTo,
        icon: ArrowRight,
        testID: TestIds.taskMenu.moveTo,
        onPress: () => setMoveTask(t),
      });
    if (canSeeOriginal(t))
      menuActions.push({
        key: 'original',
        label: LS.linked.openOriginal,
        icon: Layers,
        testID: TestIds.linked.cardMenuOpenOriginal,
        onPress: () => handle(t, { kind: 'original' }),
      });
    menuActions.push({
      key: 'pin',
      label: isPinned ? BS.card.unpin : BS.card.pin,
      icon: isPinned ? PinOff : Pin,
      testID: TestIds.taskMenu.pin,
      onPress: () => (isPinned ? unpinTask(t.projectId, t.id) : pinTask(t.projectId, t.id, pins)),
    });
    if (canEdit)
      menuActions.push(
        {
          key: 'archive',
          label: BS.card.archive,
          icon: Archive,
          testID: TestIds.taskMenu.archive,
          onPress: () => askArchive(() => setLinkedArchived(t.projectId, t.id, true)),
        },
        {
          key: 'remove',
          label: fmt(LS.linked.removeFrom, { project: project.name }),
          icon: ListX,
          destructive: true,
          testID: TestIds.linked.cardMenuRemove,
          onPress: () => setRemoveLinked(t),
        },
      );
  } else if (menuTask && project) {
    const t = menuTask;
    const isPinned = pinned.has(`${t.projectId}/${t.id}`);
    const col = visible.get(t.columnId) ?? [];
    const idx = col.findIndex((x) => x.id === t.id);
    menuActions.push({
      key: 'open',
      label: BS.card.open,
      icon: ExternalLink,
      testID: TestIds.taskMenu.open,
      onPress: () => handle(t, { kind: 'open' }),
    });
    if (canWork(t)) {
      menuActions.push(
        {
          key: 'move',
          label: BS.card.moveTo,
          icon: ArrowRight,
          testID: TestIds.taskMenu.moveTo,
          onPress: () => setMoveTask(t),
        },
        {
          key: 'complete',
          label: t.statusCategory === 'done' ? BS.card.reopen : BS.card.complete,
          icon: t.statusCategory === 'done' ? RotateCcw : CircleCheck,
          testID: TestIds.taskMenu.complete,
          onPress: () => handle(t, { kind: 'complete' }),
        },
      );
    }
    if (canEdit) {
      if (manual && idx > 0)
        menuActions.push({
          key: 'up',
          label: BS.card.moveUp,
          icon: ArrowUp,
          testID: TestIds.taskMenu.moveUp,
          onPress: () => handle(t, { kind: 'up' }),
        });
      if (manual && idx >= 0 && idx < col.length - 1)
        menuActions.push({
          key: 'down',
          label: BS.card.moveDown,
          icon: ArrowDown,
          testID: TestIds.taskMenu.moveDown,
          onPress: () => handle(t, { kind: 'down' }),
        });
    }
    if (onChangeDue && canEdit)
      menuActions.push({
        key: 'change-due',
        label: LS.calendar.changeDue,
        icon: CalendarClock,
        testID: TestIds.calendar.changeDue,
        onPress: () => onChangeDue(t),
      });
    menuActions.push({
      key: 'pin',
      label: isPinned ? BS.card.unpin : BS.card.pin,
      icon: isPinned ? PinOff : Pin,
      testID: TestIds.taskMenu.pin,
      onPress: () => (isPinned ? unpinTask(t.projectId, t.id) : pinTask(t.projectId, t.id, pins)),
    });
    if (canEdit) {
      menuActions.push(
        {
          key: 'archive',
          label: BS.card.archive,
          icon: Archive,
          testID: TestIds.taskMenu.archive,
          onPress: () => askArchive(() => archiveTask(t.projectId, t.id)),
        },
        {
          key: 'delete',
          label: BS.card.delete,
          icon: Trash2,
          destructive: true,
          testID: TestIds.taskMenu.delete,
          onPress: () => setDeleteTask(t),
        },
      );
    }
  }

  const linkedAllowed =
    moveTaskState && project && isLinked(moveTaskState)
      ? new Set(allowedColumnIds(project.columns, moveTaskState) ?? [])
      : null;
  const moveSections =
    moveTaskState && project && linkedAllowed
      ? [
          {
            title:
              moveTaskState.linkState === 'frozen' ? undefined : followsStatusTitle(moveTaskState),
            actions: project.columns
              .filter((c) => linkedAllowed.has(c.id))
              .map<SheetAction>((c) => ({
                key: c.id,
                label: c.name,
                checked: c.id === moveTaskState.columnId,
                testID: TestIds.taskMenu.status(c.id),
                onPress: () => handle(moveTaskState, { kind: 'move', columnId: c.id }),
              })),
          },
        ]
      : moveTaskState && project
        ? [
            {
              // D5: one list in board order; no grouping by status type.
              actions: sortColumns(project.columns).map<SheetAction>((c) => ({
                key: c.id,
                label: c.name,
                checked: c.id === moveTaskState.columnId,
                testID: TestIds.taskMenu.status(c.id),
                onPress: () => handle(moveTaskState, { kind: 'move', columnId: c.id }),
              })),
            },
          ]
        : [];

  const subCount = deleteTask ? descendants(deleteTask.id) : 0;

  const element = (
    <>
      <ActionSheet
        open={menuTask !== null}
        onClose={() => setMenuTask(null)}
        title={menuTask?.title}
        message={menuNote(project, canEdit, menuTask ? canWork(menuTask) : false)}
        actions={menuActions}
      />
      <ActionSheet
        open={moveTaskState !== null}
        onClose={() => setMoveTask(null)}
        title={BS.card.moveTo}
        sections={moveSections}
      />
      <ConfirmDialog
        open={deleteTask !== null}
        onClose={() => setDeleteTask(null)}
        title={BS.deleteTask.title}
        description={[
          BS.deleteTask.body,
          subCount > 0 ? fmt(BS.deleteTask.subtasks, { n: subCount }) : null,
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={BS.deleteTask.confirm}
        destructive
        confirmTestID={TestIds.taskMenu.deleteConfirm}
        cancelTestID={TestIds.taskMenu.deleteCancel}
        onConfirm={() => deleteTask && softDeleteTask(deleteTask.projectId, deleteTask.id)}
      />
      <ConfirmDialog
        open={removeLinked !== null}
        onClose={() => setRemoveLinked(null)}
        title={fmt(LS.linked.removeTitle, { project: project?.name ?? '' })}
        description={fmt(LS.linked.removeBody, {
          original: removeLinked?.snapshot?.projectName ?? '',
        })}
        confirmLabel={LS.linked.remove}
        destructive
        confirmTestID={TestIds.linked.removeConfirm}
        cancelTestID={TestIds.linked.removeCancel}
        onConfirm={() => removeLinked && removeLinkedTask(removeLinked.projectId, removeLinked.id)}
      />
      {confirmElement}
    </>
  );

  return { element, handle, canWork };
}
