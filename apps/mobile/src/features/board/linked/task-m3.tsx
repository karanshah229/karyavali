import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { CircleAlert, Copy, FolderInput, Layers } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  moveTaskToProject,
  useBoardTasks,
  useProjects,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { fmt } from '@/i18n';

import { CopySheet } from '../components/copy-sheet';
import { ProjectPickerSheet } from '../components/project-picker-sheet';
import { originalDeleteNote } from '../domain/linked';
import { moveLines } from '../domain/m3-flows';
import { LS } from '../m3-strings';
import { taskHref } from '../navigation';

/** Keys of the three M3 items in the T3 ⋯ menu. */
export const M3_MENU_KEYS = ['m3-move', 'm3-copy', 'm3-show-in'] as const;

type MenuOption = {
  key: string;
  label: string;
  icon: typeof Copy;
  testID: string;
};

type Input = {
  task: TaskDoc;
  project: ProjectDoc | null;
  /** Owner or Member of the task's project. */
  canEdit: boolean;
  taskOnly: boolean;
  shortId: string | null;
  parentShortId: string | null;
  nameOf(id: string): string;
};

type MoveState =
  | { kind: 'idle' }
  | { kind: 'moving'; target: ProjectDoc }
  | { kind: 'failed'; target: ProjectDoc };

/**
 * The M3 part of T3 for an ordinary task (ux-spec 12A.3, 12A.7, 12A.8, 12A.18): the ⋯ menu
 * section ("Move to project…", "Make a copy…", "Show in another project…"), T15 in both modes,
 * T19, T16, the "Moving to {project}…" line and the extra delete-alert sentence ("Also shown in
 * {n} other projects"; the T3 footer was removed in F-4d viii, History keeps
 * the record). task-detail-screen.tsx only wires the pieces.
 */
export function useTaskM3(input: Input) {
  const { task, project, canEdit, taskOnly, shortId, parentShortId, nameOf } = input;
  const router = useRouter();
  const projects = useProjects().data;
  const [pickerMode, setPickerMode] = React.useState<'add' | 'move'>('add');
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [copyOpen, setCopyOpen] = React.useState(false);
  const [moveTarget, setMoveTarget] = React.useState<ProjectDoc | null>(null);
  const [move, setMove] = React.useState<MoveState>({ kind: 'idle' });

  const live = !task.archived && !task.deletedAt && !project?.archived && task.kind !== 'mirror';
  const otherProjects = projects.some((p) => !p.archived && p.id !== task.projectId);
  // Subtree size for T19 (descendants, any depth), only while the alert is up.
  const projectTasks = useBoardTasks(moveTarget && !taskOnly ? task.projectId : null).data;
  const subtreeCount = moveTarget
    ? projectTasks.filter((t) => !t.deletedAt && (t.ancestorIds ?? []).includes(task.id)).length ||
      (task.subtaskCount ?? 0)
    : 0;

  // Also with nowhere to go: T15 then says so (12A.3 empty state). A dead row said nothing (KD-2).
  const canMove = live && canEdit;
  const options: MenuOption[] = [];
  if (canMove)
    options.push({
      key: 'm3-move',
      label: LS.menu.move,
      icon: FolderInput,
      testID: TestIds.taskM3.menuMove,
    });
  if (live && task.kind !== 'mirror')
    options.push({
      key: 'm3-copy',
      label: LS.menu.copy,
      icon: Copy,
      testID: TestIds.taskM3.menuCopy,
    });
  if (live && otherProjects)
    options.push({
      key: 'm3-show-in',
      label: LS.menu.showIn,
      icon: Layers,
      testID: TestIds.taskM3.menuAddToProject,
    });

  /** Handles an M3 menu key; false for other keys. */
  const onSelect = (key: string): boolean => {
    if (key === 'm3-move') {
      setPickerMode('move');
      setPickerOpen(true);
    } else if (key === 'm3-copy') setCopyOpen(true);
    else if (key === 'm3-show-in') {
      setPickerMode('add');
      setPickerOpen(true);
    } else return false;
    return true;
  };

  const runMove = async (target: ProjectDoc) => {
    setMove({ kind: 'moving', target });
    const out = await moveTaskToProject({
      projectId: task.projectId,
      taskId: task.id,
      toProjectId: target.id,
    });
    if (!out.ok) {
      setMove({ kind: 'failed', target });
      return;
    }
    setMove({ kind: 'idle' });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    AccessibilityInfo.announceForAccessibility(
      fmt(LS.move.movedAnnouncement, { project: target.name, id: out.result.shortId }),
    );
    router.replace(taskHref(out.result.projectId, out.result.taskId));
  };

  const moving = move.kind === 'moving';
  const banner =
    move.kind === 'moving' ? (
      <View
        testID={TestIds.taskM3.moving}
        className="mt-2 flex-row items-center gap-2 rounded-lg bg-muted p-3"
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator size="small" />
        <Text className="flex-1">{fmt(LS.move.moving, { project: move.target.name })}</Text>
      </View>
    ) : move.kind === 'failed' ? (
      <View
        testID={TestIds.taskM3.moveError}
        className="mt-2 flex-row flex-wrap items-center gap-2 rounded-lg bg-destructive-tint p-3"
        role="alert"
      >
        <Icon as={CircleAlert} size={18} className="text-destructive" />
        <Text className="flex-1 text-destructive">{LS.move.failed}</Text>
        <Button
          variant="outline"
          testID={TestIds.taskM3.moveRetry}
          onPress={() => void runMove(move.target)}
        >
          <Text>{LS.move.retry}</Text>
        </Button>
      </View>
    ) : null;

  const confirm = moveTarget
    ? moveLines({
        task,
        sourceTags: project?.tags ?? {},
        sourceFieldDefs: project?.fieldDefs,
        target: moveTarget,
        subtaskCount: subtreeCount,
        parentShortId,
        nameOf,
      })
    : null;

  const elements = (
    <>
      {live ? (
        <ProjectPickerSheet
          open={pickerOpen}
          mode={pickerMode}
          task={task}
          taskProject={project}
          shortId={shortId}
          onClose={() => setPickerOpen(false)}
          onPickMove={(p) => {
            // A title being typed gets its keyboard back when the sheet closes; it would cover T19's buttons.
            Keyboard.dismiss();
            setMoveTarget(p);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={moveTarget !== null}
        onClose={() => setMoveTarget(null)}
        testID={TestIds.moveConfirm.dialog}
        title={confirm?.title ?? ''}
        description={confirm?.lines.join('\n') ?? ''}
        confirmLabel={LS.move.confirm}
        cancelLabel={LS.move.cancel}
        confirmTestID={TestIds.moveConfirm.move}
        cancelTestID={TestIds.moveConfirm.cancel}
        onConfirm={() => {
          if (moveTarget) void runMove(moveTarget);
        }}
      />
      {live ? (
        <CopySheet
          open={copyOpen}
          task={task}
          taskProject={project}
          canEditHere={canEdit}
          taskOnly={taskOnly}
          onClose={() => setCopyOpen(false)}
          onCopied={(c) => router.push(taskHref(c.projectId, c.taskId))}
        />
      ) : null}
    </>
  );

  return {
    options,
    onSelect,
    banner,
    moving,
    /** T3 Project row (F-4d xiii): tapping it starts this same Move flow. */
    canMove,
    startMove: () => onSelect('m3-move'),
    deleteNote: originalDeleteNote(task),
    elements,
  };
}
