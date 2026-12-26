import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';

import { LIMITS, validateTaskTitle } from '@karyavali/shared';

import { FormField } from '@/components/form-field';
import { ListRow, ListSection } from '@/components/list-row';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  copyTask,
  firstOpenTasks,
  useBoardTasks,
  useProjects,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useSubmitKeys } from '@/lib/submit-keys';

import { CopyTarget } from './copy-target';
import {
  copyAssigneesHint,
  copyFieldsNote,
  copyTagsNote,
  defaultCopyTarget,
} from '../domain/m3-flows';
import { useCopySubtasks } from '../hooks/use-copy-subtasks';
import { LS } from '../m3-strings';

type Props = {
  open: boolean;
  task: TaskDoc;
  taskProject: ProjectDoc | null;
  /** Can the viewer add tasks in the task's own project (Owner or Member)? */
  canEditHere: boolean;
  /** Task-only viewers don't see the subtree. */
  taskOnly: boolean;
  onClose(): void;
  /** The copy was made: push its T3. */
  onCopied(target: { projectId: string; taskId: string }): void;
};

/**
 * T16 Make a copy (ux-spec 12A.8). Title, target project (Owner or Member, unarchived), and the
 * Subtasks / Checklist / Assignees switches. One offline batch; the server adds the Clones pair.
 */
export function CopySheet({
  open,
  task,
  taskProject,
  canEditHere,
  taskOnly,
  onClose,
  onCopied,
}: Props) {
  const { colors } = useColorScheme();
  const projects = useProjects().data;
  const [title, setTitle] = React.useState(task.title);
  const [targetId, setTargetId] = React.useState<string | null>(null);
  const [withSubtasks, setWithSubtasks] = React.useState(true);
  const [withChecklist, setWithChecklist] = React.useState(true);
  const [withAssignees, setWithAssignees] = React.useState(false);

  const [openedAt, setOpenedAt] = React.useState(open);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setTitle(task.title);
      setTargetId(null);
      setWithSubtasks(true);
      setWithChecklist(true);
      setWithAssignees(false);
    }
  }

  const { subtasks, waiting, incomplete } = useCopySubtasks(open, task, taskOnly);
  // The copy never lacks subtasks without a word (KD-65).
  const subtasksNote =
    taskOnly && (task.subtaskCount ?? 0) > 0
      ? LS.copy.noSubtasksHere
      : incomplete && withSubtasks
        ? LS.copy.someSubtasksMissing
        : null;

  const fallback = defaultCopyTarget(
    canEditHere ? task.projectId : '',
    projects.filter((p) => p.personal),
  );
  const chosen = targetId ?? (canEditHere ? task.projectId : fallback);
  const target =
    projects.find((p) => p.id === chosen) ?? (chosen === task.projectId ? taskProject : null);
  const targetTasks = useBoardTasks(open && target ? target.id : null).data;

  const titleOk = validateTaskTitle(title) === null;
  const copied = withSubtasks ? [task, ...subtasks] : [task];
  const tagsNote = target && taskProject ? copyTagsNote(copied, taskProject.tags, target) : null;
  const fieldsNote =
    target && taskProject ? copyFieldsNote(copied, taskProject.fieldDefs, target) : null;
  const checklistCount = copied.reduce((n, t) => n + (t.checklist ?? []).length, 0);
  const anyAssignees = copied.some((t) => t.assigneeIds.length > 0);
  const assigneesHint = copyAssigneesHint(copied, target);

  const create = () => {
    if (!titleOk || !target || !taskProject || waiting) return;
    const copy = copyTask({
      original: task,
      originalProject: taskProject,
      target,
      title,
      includeSubtasks: withSubtasks && subtasks.length > 0,
      includeChecklist: withChecklist,
      includeAssignees: withAssignees,
      subtasks,
      targetSiblings: firstOpenTasks(target, targetTasks),
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
    onCopied(copy);
  };
  // Desktop web (KD-3): Enter or Ctrl/Cmd+Enter in the title copies.
  const titleKeys = useSubmitKeys({ onSubmit: create });

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={LS.copy.title}
      testID={TestIds.copy.sheet}
    >
      <SheetHeader title={LS.copy.title} onClose={onClose} closeTestID={TestIds.copy.cancel} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 8 }}
      >
        <View className="mx-4 mt-2 gap-groups">
          <FormField label={LS.copy.titleLabel}>
            <TextInput
              testID={TestIds.copy.titleInput}
              value={title}
              onChangeText={setTitle}
              maxLength={LIMITS.taskTitle}
              accessibilityLabel={LS.copy.titleLabel}
              {...titleKeys}
              placeholderTextColor={colors.mutedForeground}
              className="min-h-12 rounded-control border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
            />
          </FormField>

          <CopyTarget key={String(open)} target={target} onPick={setTargetId} />

          {waiting || subtasks.length > 0 || checklistCount > 0 || anyAssignees ? (
            <ListSection header={LS.copy.include}>
              {waiting ? (
                <ListRow
                  testID={TestIds.copy.loadingSubtasks}
                  title={LS.copy.loadingSubtasks}
                  trailing={<ActivityIndicator color={colors.mutedForeground} />}
                />
              ) : subtasks.length > 0 ? (
                <ListRow
                  testID={TestIds.copy.includeSubtasks}
                  title={fmt(LS.copy.subtasks, { n: subtasks.length })}
                  switch={{ checked: withSubtasks, onCheckedChange: setWithSubtasks }}
                />
              ) : null}
              {checklistCount > 0 ? (
                <ListRow
                  testID={TestIds.copy.includeChecklist}
                  title={fmt(LS.copy.checklist, { n: checklistCount })}
                  subtitle={LS.copy.checklistHint}
                  switch={{ checked: withChecklist, onCheckedChange: setWithChecklist }}
                  accessibilityLabel={fmt(LS.copy.checklist, { n: checklistCount })}
                  accessibilityHint={LS.copy.checklistHint}
                />
              ) : null}
              {anyAssignees ? (
                <ListRow
                  testID={TestIds.copy.includeAssignees}
                  title={LS.copy.assignees}
                  subtitle={assigneesHint}
                  switch={{ checked: withAssignees, onCheckedChange: setWithAssignees }}
                  accessibilityLabel={LS.copy.assignees}
                  accessibilityHint={assigneesHint ?? undefined}
                />
              ) : null}
            </ListSection>
          ) : null}
        </View>

        {subtasksNote ? (
          <Text
            testID={TestIds.copy.subtasksNote}
            variant="footnote"
            className="mx-4 mt-3 text-foreground"
            accessibilityLiveRegion="polite"
          >
            {subtasksNote}
          </Text>
        ) : null}
        <Text variant="footnote" className="mx-4 mt-3 text-muted-foreground">
          {LS.copy.footnote}
        </Text>
        {tagsNote ? (
          <Text
            testID={TestIds.copy.tagsNote}
            variant="footnote"
            className="mx-4 mt-1 text-muted-foreground"
          >
            {tagsNote}
          </Text>
        ) : null}
        {fieldsNote ? (
          <Text
            testID={TestIds.copy.fieldsNote}
            variant="footnote"
            className="mx-4 mt-1 text-muted-foreground"
          >
            {fieldsNote}
          </Text>
        ) : null}
      </ScrollView>
      <SheetFooter>
        <Button
          testID={TestIds.copy.create}
          onPress={create}
          disabled={!titleOk || !target || waiting}
          accessibilityLabel={LS.copy.create}
        >
          <Text>{LS.copy.create}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
