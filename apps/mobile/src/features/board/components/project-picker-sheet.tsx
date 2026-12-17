import * as Haptics from 'expo-haptics';
import {
  Check,
  CircleCheck,
  Circle,
  ChevronRight,
  FolderPlus,
  Search,
  WifiOff,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  addLinkedTask,
  linkedTaskId,
  removeLinkedTask,
  usePinLookup,
  useProjectRole,
  useProjects,
  useTask,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, S } from '@/i18n';
import { cn } from '@/lib/utils';

import {
  peopleSubtitle,
  pickerProjects,
  pickerRowState,
  type PickerMode,
} from '../domain/m3-flows';
import { LS } from '../m3-strings';
import { useLinkedWarning } from './linked-warning';

const HOST = 'project-picker';
const SEARCH_FROM = 8;

type Props = {
  open: boolean;
  mode: PickerMode;
  /** The task acted on (an ordinary task: Linked tasks never open T15). */
  task: TaskDoc;
  taskProject: ProjectDoc | null;
  shortId: string | null;
  onClose(): void;
  /** Move mode: a project was tapped (opens T19). */
  onPickMove?(project: ProjectDoc): void;
};

/**
 * T15 Project picker (ux-spec 12A.3). Add mode ticks projects and adds a Linked task to each at
 * once (T18 first when it applies); a second tap in the same visit removes it again. Move mode
 * hands the tapped project to T19 and needs a connection; the task's own project is listed first,
 * checked, so the sheet always says where the task is (KD-2).
 */
export function ProjectPickerSheet({
  open,
  mode,
  task,
  taskProject,
  shortId,
  onClose,
  onPickMove,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const online = useIsOnline();
  const { data: projects, loading } = useProjects();
  const { projects: pinned } = usePinLookup();
  const warning = useLinkedWarning(HOST);
  const [search, setSearch] = React.useState('');
  const [addedHere, setAddedHere] = React.useState<ReadonlySet<string>>(new Set());
  const [offlineRow, setOfflineRow] = React.useState<string | null>(null);

  // A fresh visit each time the sheet opens.
  const [openedAt, setOpenedAt] = React.useState(open);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setSearch('');
      setAddedHere(new Set());
      setOfflineRow(null);
    }
  }

  const candidates = pickerProjects(projects, task.projectId, pinned, '');
  const listed = pickerProjects(projects, task.projectId, pinned, search);
  // A new-task draft (D7/D8) has no id yet, so it has no Linked tasks (mirrorDocId would throw).
  const mirrorId = task.id ? linkedTaskId(task) : null;

  const add = (project: ProjectDoc) => {
    if (!taskProject) return;
    warning.confirm(project, () => {
      void addLinkedTask({ holder: project, original: task, originalProject: taskProject });
      setAddedHere((s) => new Set([...s, project.id]));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      AccessibilityInfo.announceForAccessibility(fmt(LS.picker.addedTo, { project: project.name }));
    });
  };

  const undo = (project: ProjectDoc) => {
    if (mirrorId) removeLinkedTask(project.id, mirrorId);
    setAddedHere((s) => new Set([...s].filter((id) => id !== project.id)));
    AccessibilityInfo.announceForAccessibility(
      fmt(LS.picker.removedFrom, { project: project.name }),
    );
  };

  const pickMove = (project: ProjectDoc) => {
    if (!online) {
      setOfflineRow(project.id);
      return;
    }
    onClose();
    runAfterSheetsClose(() => onPickMove?.(project));
  };

  const title = mode === 'add' ? LS.picker.addTitle : LS.picker.moveTitle;
  const ios = Platform.OS === 'ios';
  const showLeading = mode === 'move' || !ios;

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={title}
      testID={TestIds.projectPicker.sheet}
      portalHost={HOST}
    >
      <View style={{ flexShrink: 1, paddingBottom: insets.bottom + 8 }}>
        <View className="min-h-12 flex-row items-center px-2">
          <View className="min-w-16 items-start">
            {showLeading ? (
              <Pressable
                testID={TestIds.projectPicker.cancel}
                onPress={onClose}
                role="button"
                accessibilityLabel={ios ? LS.picker.cancel : LS.picker.close}
                className="min-h-12 justify-center px-2"
              >
                {ios ? (
                  <Text className="text-primary">{LS.picker.cancel}</Text>
                ) : (
                  <Icon as={X} size={22} className="text-foreground" />
                )}
              </Pressable>
            ) : null}
          </View>
          <Text variant="headline" role="heading" className="flex-1 text-center">
            {title}
          </Text>
          <View className="min-w-16 items-end">
            {mode === 'add' ? (
              <Pressable
                testID={TestIds.projectPicker.done}
                onPress={onClose}
                role="button"
                accessibilityLabel={LS.picker.done}
                className="min-h-12 justify-center px-2"
              >
                <Text className="font-semibold text-primary">{LS.picker.done}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <View className="gap-1 px-4 pb-2">
          <Text variant="footnote" className="text-muted-foreground" numberOfLines={2}>
            {[task.title, shortId].filter(Boolean).join(' · ')}
          </Text>
          {mode === 'add' ? (
            <Text variant="footnote" className="text-muted-foreground">
              {LS.picker.addHelp}
            </Text>
          ) : null}
        </View>
        {candidates.length > SEARCH_FROM ? (
          <View className="mx-4 mb-2 min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-background px-3">
            <Icon as={Search} size={18} className="text-muted-foreground" />
            <TextInput
              testID={TestIds.projectPicker.search}
              value={search}
              onChangeText={setSearch}
              placeholder={LS.picker.search}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={LS.picker.search}
              className="min-h-12 flex-1 text-foreground ios:text-body-ios android:text-body-android"
            />
          </View>
        ) : null}
        {mode === 'move' && taskProject ? <CurrentRow project={taskProject} /> : null}
        {candidates.length === 0 && loading ? (
          <View
            testID={TestIds.projectPicker.loading}
            accessible
            accessibilityLabel={S.projects.loading}
            className="gap-2 px-4 py-2"
          >
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </View>
        ) : candidates.length === 0 && mode === 'move' ? (
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            <EmptyState
              testID={TestIds.projectPicker.empty}
              icon={FolderPlus}
              title={LS.picker.emptyTitle}
              body={LS.picker.emptyBody}
            />
          </ScrollView>
        ) : (
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            {listed.map((p) => (
              <PickerRow
                key={p.id}
                mode={mode}
                project={p}
                task={task}
                mirrorId={mirrorId}
                addedHere={addedHere.has(p.id)}
                offline={offlineRow === p.id}
                onAdd={add}
                onUndo={undo}
                onMove={pickMove}
              />
            ))}
            <Text variant="footnote" className="px-4 pb-2 pt-3 text-muted-foreground">
              {mode === 'add' ? LS.picker.addFootnote : LS.picker.moveFootnote}
            </Text>
          </ScrollView>
        )}
      </View>
      {warning.element}
    </ControlledSheet>
  );
}

/** Move mode: the project the task is in now (not a choice). */
function CurrentRow({ project }: { project: ProjectDoc }) {
  return (
    <View
      testID={TestIds.projectPicker.current}
      accessible
      accessibilityLabel={`${project.name}, ${LS.picker.current}`}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2"
    >
      <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={32} />
      <View className="flex-1">
        <Text numberOfLines={1}>{project.name}</Text>
        <Text variant="footnote" className="text-muted-foreground">
          {LS.picker.current}
        </Text>
      </View>
      <Icon as={Check} size={20} className="text-primary" />
    </View>
  );
}

function PickerRow({
  mode,
  project,
  task,
  mirrorId,
  addedHere,
  offline,
  onAdd,
  onUndo,
  onMove,
}: {
  mode: PickerMode;
  project: ProjectDoc;
  task: TaskDoc;
  mirrorId: string | null;
  addedHere: boolean;
  offline: boolean;
  onAdd(p: ProjectDoc): void;
  onUndo(p: ProjectDoc): void;
  onMove(p: ProjectDoc): void;
}) {
  const { role, loading } = useProjectRole(project);
  const existing = useTask(mode === 'add' ? project.id : null, mirrorId).data;
  const linkedThere = !!existing && !existing.deletedAt;
  const state = pickerRowState({
    mode,
    project,
    taskProjectId: task.projectId,
    role,
    linkedThere,
    addedHere,
  });
  if (state.kind === 'hidden') return null;
  const people = peopleSubtitle(project);
  const dimmed = !loading && (state.kind === 'already' || state.kind === 'view_only');
  const subtitle =
    state.kind === 'added'
      ? LS.picker.added
      : state.kind === 'already'
        ? LS.picker.alreadyHere
        : state.kind === 'view_only'
          ? LS.picker.viewOnly
          : people;

  const onPress = () => {
    if (loading || dimmed) return;
    if (mode === 'move') onMove(project);
    else if (state.kind === 'added') onUndo(project);
    else if (state.kind === 'eligible') onAdd(project);
  };

  const checked = state.kind === 'added' || state.kind === 'already';
  const label =
    mode === 'move'
      ? dimmed
        ? fmt(LS.picker.rowDimmed, { name: project.name, reason: LS.picker.viewOnly })
        : `${project.name}, ${people}`
      : dimmed
        ? fmt(LS.picker.rowDimmed, { name: project.name, reason: subtitle })
        : fmt(state.kind === 'added' ? LS.picker.rowSelected : LS.picker.rowNotSelected, {
            name: project.name,
            sub: people,
          });

  return (
    <View>
      <Pressable
        testID={TestIds.projectPicker.row(project.id)}
        onPress={onPress}
        disabled={dimmed}
        role={mode === 'add' ? 'checkbox' : 'button'}
        accessibilityLabel={label}
        accessibilityState={mode === 'add' ? { checked, disabled: dimmed } : { disabled: dimmed }}
        className={cn(
          'min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent',
          dimmed && 'opacity-50',
        )}
      >
        <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={32} />
        <View className="flex-1">
          <Text numberOfLines={1}>{project.name}</Text>
          <Text
            testID={state.kind === 'added' ? TestIds.projectPicker.added(project.id) : undefined}
            variant="footnote"
            className="text-muted-foreground"
          >
            {subtitle}
          </Text>
        </View>
        {mode === 'add' ? (
          <Icon
            as={checked ? CircleCheck : Circle}
            size={24}
            className={checked ? 'text-primary' : 'text-muted-foreground'}
          />
        ) : Platform.OS === 'ios' && !dimmed ? (
          <Icon as={ChevronRight} size={20} className="text-muted-foreground" />
        ) : null}
      </Pressable>
      {offline ? (
        <View
          testID={TestIds.projectPicker.offline}
          className="flex-row items-center gap-2 px-4 pb-2"
          accessibilityLiveRegion="polite"
          role="alert"
        >
          <Icon as={WifiOff} size={16} className="text-destructive" />
          <Text variant="footnote" className="flex-1 text-destructive">
            {LS.picker.offline}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
