import { useRouter } from 'expo-router';
import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleCheck,
  ExternalLink,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { STATUS_CATEGORIES } from '@karyavali/shared';

import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import {
  archiveTask,
  moveTask,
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
import { fmt } from '@/i18n';

import { canWorkOn, menuNote } from '../domain/card';
import { taskHref } from '../navigation';
import { BS } from '../strings';
import { STATUS_ICON } from './meta-icons';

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
  /** M2: assigned Viewers get "Move to…" and "Complete" on their own cards (F3 variant). */
  viewerId?: string | null;
  /** M2: completing paths ask first when blocked / Everyone completes (T13). */
  completion?: ReturnType<typeof useTaskCompletion>;
  resolveBlocker?: (taskId: string) => BlockerInfo | null;
};

/**
 * Card / row actions (ux-spec F3, §9.1, §17): context menu (Open, Move to…, Complete, Pin,
 * Archive, Delete), the Move to… status picker grouped by type (the WCAG 2.5.7 alternative to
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
}: Options) {
  const canWork = (t: TaskDoc) => canWorkOn(t, project, canEdit, viewerId ?? null);
  const router = useRouter();
  const [menuTask, setMenuTask] = React.useState<TaskDoc | null>(null);
  const [moveTaskState, setMoveTask] = React.useState<TaskDoc | null>(null);
  const [deleteTask, setDeleteTask] = React.useState<TaskDoc | null>(null);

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
        if (!canWork(task)) break;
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

  const menuActions: SheetAction[] = [];
  if (menuTask && project) {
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
          onPress: () => archiveTask(t.projectId, t.id),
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

  const moveSections =
    moveTaskState && project
      ? STATUS_CATEGORIES.map((category) => ({
          title: BS.status[category],
          actions: project.columns
            .filter((c) => c.category === category)
            .map<SheetAction>((c) => ({
              key: c.id,
              label: c.name,
              icon: STATUS_ICON[c.category],
              checked: c.id === moveTaskState.columnId,
              testID: TestIds.taskMenu.status(c.id),
              onPress: () => handle(moveTaskState, { kind: 'move', columnId: c.id }),
            })),
        })).filter((s) => s.actions.length > 0)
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
    </>
  );

  return { element, handle, canWork };
}
