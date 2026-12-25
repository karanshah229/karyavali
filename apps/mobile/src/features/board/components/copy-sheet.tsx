import * as Haptics from 'expo-haptics';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';

import { LIMITS, validateTaskTitle } from '@karyavali/shared';

import { FormField } from '@/components/form-field';
import { ListRow, ListSection } from '@/components/list-row';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  copyTask,
  firstOpenTasks,
  useBoardTasks,
  useProjectRole,
  useProjects,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useSubmitKeys } from '@/lib/submit-keys';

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
  const [pickingProject, setPickingProject] = React.useState(false);
  const [withSubtasks, setWithSubtasks] = React.useState(true);
  const [withChecklist, setWithChecklist] = React.useState(true);
  const [withAssignees, setWithAssignees] = React.useState(false);

  const [openedAt, setOpenedAt] = React.useState(open);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setTitle(task.title);
      setTargetId(null);
      setPickingProject(false);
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

  const checklistCount = (task.checklist ?? []).length;
  const titleOk = validateTaskTitle(title) === null;
  const tagsNote = target && taskProject ? copyTagsNote(task, taskProject.tags, target) : null;
  const copied = withSubtasks ? [task, ...subtasks] : [task];
  const fieldsNote =
    target && taskProject ? copyFieldsNote(copied, taskProject.fieldDefs, target) : null;
  const assigneesHint = copyAssigneesHint(task, target);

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

          {/* The choices continue the Project row's group, under inset hairlines (O1, O2). */}
          <ListSection>
            <ListRow
              testID={TestIds.copy.project}
              title={LS.copy.project}
              value={target?.name ?? ''}
              onPress={() => setPickingProject((v) => !v)}
              expanded={pickingProject}
              accessibilityLabel={`${LS.copy.project}, ${target?.name ?? ''}`}
              trailing={
                <Icon
                  as={pickingProject ? ChevronUp : ChevronDown}
                  size="md"
                  className="text-muted-foreground"
                />
              }
            />
            {pickingProject
              ? projects.map((p) => (
                  <CopyProjectOption
                    key={p.id}
                    project={p}
                    selected={p.id === target?.id}
                    onPick={() => {
                      setTargetId(p.id);
                      setPickingProject(false);
                    }}
                  />
                ))
              : null}
          </ListSection>

          {waiting || subtasks.length > 0 || checklistCount > 0 || task.assigneeIds.length > 0 ? (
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
              {task.assigneeIds.length > 0 ? (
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

/** One project in the "Project" menu: only where you are Owner or Member (unarchived). */
function CopyProjectOption({
  project,
  selected,
  onPick,
}: {
  project: ProjectDoc;
  selected: boolean;
  onPick(): void;
}) {
  const { permissions } = useProjectRole(project);
  if (project.archived || !permissions.editTasks) return null;
  return (
    <ListRow
      testID={TestIds.copy.projectOption(project.id)}
      title={project.name}
      avatar={
        <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={24} />
      }
      selected={selected}
      onPress={onPick}
    />
  );
}
