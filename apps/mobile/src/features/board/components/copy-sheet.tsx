import * as Haptics from 'expo-haptics';
import { Check, ChevronDown } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LIMITS, validateTaskTitle } from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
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
import { cn } from '@/lib/utils';

import {
  copyAssigneesHint,
  copyFieldsNote,
  copyTagsNote,
  defaultCopyTarget,
} from '../domain/m3-flows';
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
  const insets = useSafeAreaInsets();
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

  // The whole subtree (any depth) from the project's live tasks; task-only people see none.
  const projectTasks = useBoardTasks(open && !taskOnly ? task.projectId : null).data;
  const subtasks = React.useMemo(
    () =>
      projectTasks.filter(
        (t) => !t.deletedAt && t.kind !== 'mirror' && (t.ancestorIds ?? []).includes(task.id),
      ),
    [projectTasks, task.id],
  );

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
  const fieldsNote =
    target && taskProject ? copyFieldsNote(task, taskProject.fieldDefs, target) : null;
  const assigneesHint = copyAssigneesHint(task, target);

  const create = () => {
    if (!titleOk || !target || !taskProject) return;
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
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
      >
        <View className="min-h-12 flex-row items-center px-2">
          <Pressable
            testID={TestIds.copy.cancel}
            onPress={onClose}
            role="button"
            accessibilityLabel={LS.copy.cancel}
            className="min-h-12 min-w-16 justify-center px-2"
          >
            <Text className="text-primary">{LS.copy.cancel}</Text>
          </Pressable>
          <Text variant="headline" role="heading" className="flex-1 text-center">
            {LS.copy.title}
          </Text>
          <Pressable
            testID={TestIds.copy.create}
            onPress={create}
            disabled={!titleOk || !target}
            role="button"
            accessibilityLabel={LS.copy.create}
            accessibilityState={{ disabled: !titleOk || !target }}
            className={cn(
              'min-h-12 min-w-16 items-end justify-center px-2',
              (!titleOk || !target) && 'opacity-40',
            )}
          >
            <Text className="font-semibold text-primary">{LS.copy.create}</Text>
          </Pressable>
        </View>

        <View className="mx-4 mt-2 gap-1">
          <Text variant="footnote" className="text-muted-foreground">
            {LS.copy.titleLabel}
          </Text>
          <TextInput
            testID={TestIds.copy.titleInput}
            value={title}
            onChangeText={setTitle}
            maxLength={LIMITS.taskTitle}
            accessibilityLabel={LS.copy.titleLabel}
            {...titleKeys}
            placeholderTextColor={colors.mutedForeground}
            className="min-h-12 rounded-md border border-input bg-background px-3 text-foreground ios:text-body-ios android:text-body-android"
          />
        </View>

        <Pressable
          testID={TestIds.copy.project}
          onPress={() => setPickingProject((v) => !v)}
          role="button"
          accessibilityLabel={`${LS.copy.project}, ${target?.name ?? ''}`}
          accessibilityState={{ expanded: pickingProject }}
          className="mx-4 mt-3 min-h-12 flex-row items-center gap-3 rounded-lg bg-muted px-3"
        >
          <Text className="flex-1">{LS.copy.project}</Text>
          <Text className="text-muted-foreground" numberOfLines={1}>
            {target?.name ?? ''}
          </Text>
          <Icon as={ChevronDown} size={18} className="text-muted-foreground" />
        </Pressable>
        {pickingProject ? (
          <View className="mx-4 mt-1 overflow-hidden rounded-lg border border-border">
            {projects.map((p) => (
              <CopyProjectOption
                key={p.id}
                project={p}
                selected={p.id === target?.id}
                onPick={() => {
                  setTargetId(p.id);
                  setPickingProject(false);
                }}
              />
            ))}
          </View>
        ) : null}

        {subtasks.length > 0 || checklistCount > 0 || task.assigneeIds.length > 0 ? (
          <Text variant="section" role="heading" className="mx-4 mt-4 pb-1">
            {LS.copy.include}
          </Text>
        ) : null}
        {subtasks.length > 0 ? (
          <SwitchRow
            testID={TestIds.copy.includeSubtasks}
            label={fmt(LS.copy.subtasks, { n: subtasks.length })}
            value={withSubtasks}
            onChange={setWithSubtasks}
          />
        ) : null}
        {checklistCount > 0 ? (
          <SwitchRow
            testID={TestIds.copy.includeChecklist}
            label={fmt(LS.copy.checklist, { n: checklistCount })}
            hint={LS.copy.checklistHint}
            value={withChecklist}
            onChange={setWithChecklist}
          />
        ) : null}
        {task.assigneeIds.length > 0 ? (
          <SwitchRow
            testID={TestIds.copy.includeAssignees}
            label={LS.copy.assignees}
            hint={assigneesHint ?? undefined}
            value={withAssignees}
            onChange={setWithAssignees}
          />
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
          <Text variant="footnote" className="mx-4 mt-1 text-muted-foreground">
            {fieldsNote}
          </Text>
        ) : null}
      </ScrollView>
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
    <Pressable
      testID={TestIds.copy.projectOption(project.id)}
      onPress={onPick}
      role="radio"
      accessibilityLabel={project.name}
      accessibilityState={{ checked: selected }}
      className="min-h-12 flex-row items-center gap-3 px-3 active:bg-accent"
    >
      <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={24} />
      <Text className="flex-1" numberOfLines={1}>
        {project.name}
      </Text>
      {selected ? <Icon as={Check} size={18} className="text-primary" /> : null}
    </Pressable>
  );
}

function SwitchRow({
  testID,
  label,
  hint,
  value,
  onChange,
}: {
  testID: string;
  label: string;
  hint?: string;
  value: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <View className="mx-4 min-h-12 flex-row items-center gap-3 py-2">
      <View className="flex-1">
        <Text>{label}</Text>
        {hint ? (
          <Text variant="footnote" className="text-muted-foreground">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        testID={testID}
        checked={value}
        onCheckedChange={onChange}
        accessibilityLabel={label}
        accessibilityHint={hint}
      />
    </View>
  );
}
