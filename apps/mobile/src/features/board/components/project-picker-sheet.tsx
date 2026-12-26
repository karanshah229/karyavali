import * as Haptics from 'expo-haptics';
import { Check, CircleCheck, Circle, ChevronRight, FolderPlus, WifiOff } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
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
import { RowHairline } from '@/features/tasks/components/property-row';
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
  /**
   * Move mode for several tasks (KD-62, KD-63): the words that speak of them. To show them in
   * another project it has its own title, and no project they are in now (`own`: the one all of
   * them are in, which is not listed).
   */
  many?: {
    about: string;
    offline: string;
    footnote: string;
    current?: string;
    show?: { title: string; help: string; own: string | null };
  };
  /** Move mode: a project was tapped (opens T19). */
  onPickMove?(project: ProjectDoc): void;
  /** Add mode: the task was added to a project. */
  onAdded?(): void;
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
  many,
  onClose,
  onPickMove,
  onAdded,
}: Props) {
  const insets = useSafeAreaInsets();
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

  const show = many?.show;
  const ownId = show ? (show.own ?? '') : task.projectId;
  const candidates = pickerProjects(projects, ownId, pinned, '');
  const listed = pickerProjects(projects, ownId, pinned, search);
  // A new-task draft (D7/D8) has no id yet, so it has no Linked tasks (mirrorDocId would throw).
  const mirrorId = task.id ? linkedTaskId(task) : null;

  const add = (project: ProjectDoc) => {
    if (!taskProject) return;
    warning.confirm(project, () => {
      void addLinkedTask({ holder: project, original: task, originalProject: taskProject });
      setAddedHere((s) => new Set([...s, project.id]));
      onAdded?.();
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

  const title = show?.title ?? (mode === 'add' ? LS.picker.addTitle : LS.picker.moveTitle);
  const help = show?.help ?? (mode === 'add' ? LS.picker.addHelp : null);

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={title}
      testID={TestIds.projectPicker.sheet}
      portalHost={HOST}
    >
      <View style={{ flexShrink: 1, paddingBottom: insets.bottom + 8 }}>
        {/* Add applies each tap at once, so it ends in "Done"; Move closes with ×. */}
        {mode === 'add' ? (
          <SheetHeader
            title={title}
            action={{ label: LS.picker.done, onPress: onClose, testID: TestIds.projectPicker.done }}
          />
        ) : (
          <SheetHeader
            title={title}
            onClose={onClose}
            closeLabel={LS.picker.close}
            closeTestID={TestIds.projectPicker.cancel}
          />
        )}
        <View className="gap-1 px-4 pb-2">
          <Text variant="footnote" className="text-muted-foreground" numberOfLines={2}>
            {many?.about ?? [task.title, shortId].filter(Boolean).join(' · ')}
          </Text>
          {help ? (
            <Text variant="footnote" className="text-muted-foreground">
              {help}
            </Text>
          ) : null}
        </View>
        {candidates.length > SEARCH_FROM ? (
          <SearchField
            testID={TestIds.projectPicker.search}
            value={search}
            onChangeText={setSearch}
            placeholder={LS.picker.search}
            className="mx-4 mb-2"
          />
        ) : null}
        {mode === 'move' && taskProject && !show ? (
          <View className="mx-4 mb-2 overflow-hidden rounded-group bg-card">
            <CurrentRow project={taskProject} note={many?.current ?? LS.picker.current} />
          </View>
        ) : null}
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
            {/* One filled group, as on screens (audit F8). */}
            <View className="mx-4 overflow-hidden rounded-group bg-card">
              {listed.map((p, i) => (
                <PickerRow
                  key={p.id}
                  separator={i > 0}
                  mode={mode}
                  project={p}
                  ownId={ownId}
                  mirrorId={mirrorId}
                  addedHere={addedHere.has(p.id)}
                  offline={offlineRow === p.id ? (many?.offline ?? LS.picker.offline) : null}
                  onAdd={add}
                  onUndo={undo}
                  onMove={pickMove}
                />
              ))}
            </View>
            <Text variant="footnote" className="px-8 pb-2 pt-2 text-muted-foreground">
              {mode === 'add' ? LS.picker.addFootnote : (many?.footnote ?? LS.picker.moveFootnote)}
            </Text>
          </ScrollView>
        )}
      </View>
      {warning.element}
    </ControlledSheet>
  );
}

/** Where a row's text starts: 16 inset + 32 project icon + 12 gap. */
const PICKER_ROW_TEXT_INSET = 60;

/** Move mode: the project the task is in now (not a choice). */
function CurrentRow({ project, note }: { project: ProjectDoc; note: string }) {
  return (
    <View
      testID={TestIds.projectPicker.current}
      accessible
      accessibilityLabel={`${project.name}, ${note}`}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2"
    >
      <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={32} />
      <View className="flex-1">
        <Text numberOfLines={1}>{project.name}</Text>
        <Text variant="footnote" className="text-muted-foreground">
          {note}
        </Text>
      </View>
      <Icon as={Check} size="md" className="text-primary" />
    </View>
  );
}

function PickerRow({
  separator,
  mode,
  project,
  ownId,
  mirrorId,
  addedHere,
  offline,
  onAdd,
  onUndo,
  onMove,
}: {
  /** Not the group's first row: the inset hairline above it (O2). */
  separator: boolean;
  mode: PickerMode;
  project: ProjectDoc;
  /** The project that is not a choice. */
  ownId: string;
  mirrorId: string | null;
  addedHere: boolean;
  /** Tapped without a connection: what to say. */
  offline: string | null;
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
    taskProjectId: ownId,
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
      {separator ? <RowHairline top inset={PICKER_ROW_TEXT_INSET} /> : null}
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
            size="lg"
            className={checked ? 'text-primary' : 'text-muted-foreground'}
          />
        ) : Platform.OS === 'ios' && !dimmed ? (
          <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
        ) : null}
      </Pressable>
      {offline ? (
        <View
          testID={TestIds.projectPicker.offline}
          className="flex-row items-center gap-2 px-4 pb-2"
          accessibilityLiveRegion="polite"
          role="alert"
        >
          <Icon as={WifiOff} size="sm" className="text-destructive" />
          <Text variant="footnote" className="flex-1 text-destructive">
            {offline}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
