import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  CircleCheck,
  CopyCheck,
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
  unarchiveTask,
  unpinTask,
  type Pin as PinDoc,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { BKS } from '@/features/bulk/strings';
import type { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import type { BlockerInfo } from '@/features/tasks/domain/collab-text';
import { repeatOf } from '@/features/tasks/domain/repeat';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';

import { canWorkOn, menuNote } from '../domain/card';
import { allowedColumnIds, canSeeOriginalByMembership, followsStatusTitle } from '../domain/linked';
import { LS } from '../m3-strings';
import { taskHref } from '../navigation';
import { BS } from '../strings';

import type { CardAction } from './board-view';

/** A task waiting for a "yes", and what to do after it. */
type Ask = { task: TaskDoc; onDone?: () => void };

type Options = {
  /** The project of the tasks, or (My Tasks, Search) how to find it for a task. */
  project: ProjectDoc | null | ((task: TaskDoc) => ProjectDoc | null);
  /** Live tasks of the project (for order keys, subtask counts). */
  tasks: readonly TaskDoc[];
  /** Visible order of each status (for Move up / Move down). */
  visible: ReadonlyMap<string, readonly TaskDoc[]>;
  pins: PinDoc[];
  pinned: ReadonlySet<string>;
  canEdit: boolean | ((task: TaskDoc) => boolean);
  manual: boolean;
  /** Assigned Viewers change their own cards too: all but their place in the list (F3, KD-77). */
  viewerId?: string | null;
  /** M2: completing paths ask first when blocked / Everyone completes (T13). */
  completion?: ReturnType<typeof useTaskCompletion>;
  resolveBlocker?: (taskId: string) => BlockerInfo | null;
  /** M3: projects I am a member of ("Open original" on Linked tasks). */
  myProjectIds?: ReadonlySet<string>;
  /** KD-48: "Select" after "Open" in the menu (right-click): starts selecting with this task. */
  onSelect?: (task: TaskDoc) => void;
  /** M3 J15: adds "Change due date" to the menu of ordinary tasks. */
  onChangeDue?: (task: TaskDoc) => void;
};

/**
 * Card / row actions (ux-spec F3, §9.1, §17): context menu (Open, Move to, Complete, Pin,
 * Archive, Delete), the Move to status picker grouped by type (the WCAG 2.5.7 alternative to
 * drag), the delete confirmation, and screen-reader custom actions. Returns the element to render
 * and the action handler.
 */
export function useTaskActions({
  project: projectOption,
  tasks,
  visible,
  pins,
  pinned,
  canEdit: canEditOption,
  manual,
  viewerId,
  completion,
  resolveBlocker,
  myProjectIds,
  onSelect,
  onChangeDue,
}: Options) {
  const projectOf = (t: TaskDoc | null) =>
    typeof projectOption === 'function' ? (t ? projectOption(t) : null) : projectOption;
  const mayEdit = (t: TaskDoc) =>
    typeof canEditOption === 'function' ? canEditOption(t) : canEditOption;
  const canWork = (t: TaskDoc) => canWorkOn(t, projectOf(t), mayEdit(t), viewerId ?? null);
  const router = useRouter();
  const [menuTask, setMenuTask] = React.useState<TaskDoc | null>(null);
  const [moveTaskState, setMoveTask] = React.useState<TaskDoc | null>(null);
  const [deleteAsk, setDeleteTask] = React.useState<Ask | null>(null);
  const [removeAsk, setRemoveLinked] = React.useState<Ask | null>(null);
  const deleteTask = deleteAsk?.task ?? null;
  const removeLinked = removeAsk?.task ?? null;
  const { confirm, element: confirmElement } = useConfirm();
  const isLinked = (t: TaskDoc) => t.kind === 'mirror';
  const canSeeOriginal = (t: TaskDoc) =>
    isLinked(t) && canSeeOriginalByMembership(t, myProjectIds ?? new Set());

  const inColumn = React.useCallback(
    (columnId: string, task: TaskDoc) =>
      tasks.filter(
        (t) => t.projectId === task.projectId && t.columnId === columnId && t.id !== task.id,
      ),
    [tasks],
  );

  const announceMove = (project: ProjectDoc, columnId: string) => {
    const name = project.columns.find((c) => c.id === columnId)?.name;
    if (name) AccessibilityInfo.announceForAccessibility(fmt(BS.card.moved, { status: name }));
  };

  const shift = (task: TaskDoc, delta: -1 | 1) => {
    const project = projectOf(task);
    if (!project) return;
    const list = (visible.get(task.columnId) ?? []).filter((t) => t.id !== task.id);
    const current = (visible.get(task.columnId) ?? []).findIndex((t) => t.id === task.id);
    const index = Math.max(0, Math.min(current + delta, list.length));
    moveTask(project, task, task.columnId, orderAtIndex(list, index));
  };

  /** `onDone`: the change was made (or the screen opened), not cancelled in its question. */
  const handle = (task: TaskDoc, action: CardAction, onDone?: () => void) => {
    const project = projectOf(task);
    if (!project) return;
    const canEdit = mayEdit(task);
    switch (action.kind) {
      case 'open':
        router.push(taskHref(task.projectId, task.id));
        break;
      case 'menu':
        setMenuTask(task);
        break;
      case 'select':
        onSelect?.(task);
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
            orderAtEnd(inColumn(action.columnId, task)),
          );
          announceMove(project, action.columnId);
          onDone?.();
          break;
        }
        const write = () => {
          setStatus(project, task, action.columnId, inColumn(action.columnId, task), !canEdit);
          announceMove(project, action.columnId);
          onDone?.();
        };
        if (completion)
          completion.moveTo(project, task, action.columnId, {
            write,
            resolveBlocker,
            onDone: () => onDone?.(),
          });
        else write();
        break;
      }
      case 'complete': {
        if (!canWork(task) || isLinked(task)) break;
        const target =
          task.statusCategory === 'done'
            ? project.columns.find((c) => c.category === 'open')
            : project.columns.find((c) => c.category === 'done');
        const targetTasks = target ? inColumn(target.id, task) : [];
        if (completion)
          completion.toggle(project, task, {
            onlyOwnCompletion: !canEdit,
            targetTasks,
            resolveBlocker,
            onDone: (moved) => {
              if (moved && target) announceMove(project, target.id);
              onDone?.();
            },
          });
        else {
          toggleComplete(project, task, targetTasks);
          if (target) announceMove(project, target.id);
          onDone?.();
        }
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

  /** The task's menu. `onDone` runs when one of its actions is really done. */
  const menuFor = (t: TaskDoc, onDone?: () => void): SheetAction[] => {
    const project = projectOf(t);
    const menuActions: SheetAction[] = [];
    if (!project) return menuActions;
    const canEdit = mayEdit(t);
    const doneAfter = (run: () => void) => () => {
      run();
      onDone?.();
    };
    const select: SheetAction[] = onSelect
      ? [
          {
            key: 'select',
            label: BKS.select,
            icon: CopyCheck,
            testID: TestIds.taskMenu.select,
            onPress: () => onSelect(t),
          },
        ]
      : [];
    const isPinned = pinned.has(`${t.projectId}/${t.id}`);
    const pin: SheetAction = {
      key: 'pin',
      label: isPinned ? BS.card.unpin : BS.card.pin,
      icon: isPinned ? PinOff : Pin,
      testID: TestIds.taskMenu.pin,
      onPress: doneAfter(() =>
        isPinned ? unpinTask(t.projectId, t.id) : pinTask(t.projectId, t.id, pins),
      ),
    };
    // Search lists archived tasks too: those come back, without a question.
    const archive: SheetAction = {
      key: 'archive',
      label: t.archived ? BS.unarchive : BS.card.archive,
      icon: t.archived ? ArchiveRestore : Archive,
      testID: TestIds.taskMenu.archive,
      onPress: t.archived
        ? doneAfter(() =>
            isLinked(t)
              ? setLinkedArchived(t.projectId, t.id, false)
              : unarchiveTask(t.projectId, t.id),
          )
        : () =>
            askArchive(
              doneAfter(() =>
                isLinked(t)
                  ? setLinkedArchived(t.projectId, t.id, true)
                  : archiveTask(t.projectId, t.id),
              ),
            ),
    };
    if (isLinked(t)) {
      // 12A.6 context menu: Open, Move to, Open original, Pin, Archive, Remove from {project}.
      menuActions.push(
        {
          key: 'open',
          label: BS.card.open,
          icon: ExternalLink,
          testID: TestIds.taskMenu.open,
          onPress: doneAfter(() => handle(t, { kind: 'open' })),
        },
        ...select,
      );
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
          onPress: doneAfter(() => handle(t, { kind: 'original' })),
        });
      menuActions.push(pin);
      if (canEdit)
        menuActions.push(archive, {
          key: 'remove',
          label: fmt(LS.linked.removeFrom, { project: project.name }),
          icon: ListX,
          destructive: true,
          testID: TestIds.linked.cardMenuRemove,
          onPress: () => setRemoveLinked({ task: t, onDone }),
        });
    } else {
      const col = visible.get(t.columnId) ?? [];
      const idx = col.findIndex((x) => x.id === t.id);
      menuActions.push(
        {
          key: 'open',
          label: BS.card.open,
          icon: ExternalLink,
          testID: TestIds.taskMenu.open,
          onPress: doneAfter(() => handle(t, { kind: 'open' })),
        },
        ...select,
      );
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
            onPress: doneAfter(() => handle(t, { kind: 'up' })),
          });
        if (manual && idx >= 0 && idx < col.length - 1)
          menuActions.push({
            key: 'down',
            label: BS.card.moveDown,
            icon: ArrowDown,
            testID: TestIds.taskMenu.moveDown,
            onPress: doneAfter(() => handle(t, { kind: 'down' })),
          });
      }
      if (onChangeDue && canWork(t) && !repeatOf(t))
        menuActions.push({
          key: 'change-due',
          label: LS.calendar.changeDue,
          icon: CalendarClock,
          testID: TestIds.calendar.changeDue,
          onPress: () => onChangeDue(t),
        });
      menuActions.push(pin);
      if (canWork(t)) {
        menuActions.push(archive, {
          key: 'delete',
          label: BS.card.delete,
          icon: Trash2,
          destructive: true,
          testID: TestIds.taskMenu.delete,
          onPress: () => setDeleteTask({ task: t, onDone }),
        });
      }
    }
    return menuActions;
  };

  const moveProject = projectOf(moveTaskState);

  const linkedAllowed =
    moveTaskState && moveProject && isLinked(moveTaskState)
      ? new Set(allowedColumnIds(moveProject.columns, moveTaskState) ?? [])
      : null;
  const moveSections =
    moveTaskState && moveProject && linkedAllowed
      ? [
          {
            title:
              moveTaskState.linkState === 'frozen' ? undefined : followsStatusTitle(moveTaskState),
            actions: moveProject.columns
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
      : moveTaskState && moveProject
        ? [
            {
              // D5: one list in board order; no grouping by status type.
              actions: sortColumns(moveProject.columns).map<SheetAction>((c) => ({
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
        message={menuNote(
          projectOf(menuTask),
          menuTask ? mayEdit(menuTask) : false,
          menuTask ? canWork(menuTask) : false,
        )}
        actions={menuTask ? menuFor(menuTask) : []}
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
        onConfirm={() => {
          if (!deleteTask) return;
          softDeleteTask(deleteTask.projectId, deleteTask.id);
          deleteAsk?.onDone?.();
        }}
      />
      <ConfirmDialog
        open={removeLinked !== null}
        onClose={() => setRemoveLinked(null)}
        title={fmt(LS.linked.removeTitle, { project: projectOf(removeLinked)?.name ?? '' })}
        description={fmt(LS.linked.removeBody, {
          original: removeLinked?.snapshot?.projectName ?? '',
        })}
        confirmLabel={LS.linked.remove}
        destructive
        confirmTestID={TestIds.linked.removeConfirm}
        cancelTestID={TestIds.linked.removeCancel}
        onConfirm={() => {
          if (!removeLinked) return;
          removeLinkedTask(removeLinked.projectId, removeLinked.id);
          removeAsk?.onDone?.();
        }}
      />
      {confirmElement}
    </>
  );

  return { element, handle, canWork, menuFor };
}
