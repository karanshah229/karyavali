import { Stack, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  CopyCheck,
  ExternalLink,
  FolderArchive,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';

import { shortTaskId, type Role } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { GroupItem, groupPositionAt } from '@/components/row-group';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  formatDueDate,
  millis,
  restoreTask,
  taskDueMs,
  unarchiveProject,
  unarchiveTask,
  useArchivedProjects,
  useArchivedTasks,
  useDeletedTasks,
  useProject,
  useProjectRole,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { linkedMetaText } from '@/features/board/domain/linked';
import { projectHref, taskHref } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import {
  BKS,
  RestoreBar,
  SELECT_BUTTON_AT,
  SelectButton,
  SelectionContext,
  selectionKey,
  SelectTick,
  tickedProps,
  useSelection,
  useTicked,
  type BulkTask,
} from '@/features/bulk';
import { useRouter } from '@/hooks/use-router';
import { fmt, useTimeAgo } from '@/i18n';
import { holdInputProps, withShift } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { ProjectIcon } from '../components/project-icon';
import { PS } from '../strings';

import type { LucideIcon } from 'lucide-react-native';

type RestoreRowProps = {
  title: string;
  subtitle?: string | null;
  leading?: React.ReactNode;
  actionLabel?: string;
  actionA11y?: string;
  actionIcon?: LucideIcon;
  onAction?: () => void;
  onPress?: () => void;
  testID: string;
  actionTestID?: string;
  index: number;
  count: number;
  /** Width of `leading` (24 layers tile, 40 project icon); the hairline starts after it. */
  leadingWidth?: number;
  /** Selecting (KD-58). Absent: the row can't be selected. */
  select?: {
    /** Null: not selecting now. */
    ticked: boolean | null;
    tickTestID: string;
    onStart(): void;
    /** `range`: with Shift held. */
    onToggle(range: boolean): void;
    /** Right-click. */
    onMenu(): void;
  };
};

/** Row for J9 / J10 / J11 (9.2 rows without circles) with a trailing Restore button. */
function RestoreRow({
  title,
  subtitle,
  leading,
  actionLabel,
  actionA11y,
  actionIcon = RotateCcw,
  onAction,
  onPress,
  testID,
  actionTestID,
  index,
  count,
  leadingWidth = 0,
  select,
}: RestoreRowProps) {
  // Inset hairline from the text column: 16 padding, the leading tile and its 12 gap.
  const inset = leading ? 16 + leadingWidth + 12 : 16;
  const ticked = select?.ticked ?? null;
  return (
    <GroupItem position={groupPositionAt(index, count)} inset={inset}>
      <View className={cn('min-h-14 flex-row items-center', ticked && 'bg-primary-tint')}>
        <Pressable
          testID={testID}
          onPress={select && ticked !== null ? (e) => select.onToggle(withShift(e)) : onPress}
          disabled={!onPress && !select}
          // A deleted task opens nothing: no stop for the keyboard until it can be ticked.
          focusable={!!onPress || ticked !== null}
          {...(ticked === null ? { role: onPress ? 'button' : undefined } : tickedProps(ticked))}
          {...(select
            ? holdInputProps({
                onSelect: select.onStart,
                onMenu: ticked === null ? select.onMenu : select.onStart,
              })
            : {})}
          accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
          accessibilityHint={ticked === null ? undefined : BKS.rowHint}
          accessibilityActions={
            select && ticked === null ? [{ name: 'select', label: BKS.select }] : undefined
          }
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'select') select?.onStart();
          }}
          className="min-h-14 flex-1 flex-row items-center gap-3 py-2 pl-gutter active:bg-accent"
          android_ripple={{ borderless: false }}
        >
          {leading}
          <View className="flex-1 gap-0.5">
            <Text>{title}</Text>
            {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
          </View>
          {select && ticked !== null ? (
            <View className="pr-gutter">
              <SelectTick ticked={ticked} testID={select.tickTestID} />
            </View>
          ) : null}
        </Pressable>
        {ticked === null && onAction && actionLabel ? (
          <Pressable
            testID={actionTestID}
            onPress={onAction}
            role="button"
            accessibilityLabel={actionA11y ?? actionLabel}
            className="min-h-12 flex-row items-center gap-1 px-gutter"
          >
            <Icon as={actionIcon} size="sm" className="text-primary" />
            <Text variant="subhead" className="font-semibold text-primary">
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </GroupItem>
  );
}

/** M3 (12A.18): Linked tasks show the layers tile instead of nothing. */
function linkedTile(task: TaskDoc) {
  if (task.kind !== 'mirror') return undefined;
  return (
    <View
      className="size-6 items-center justify-center rounded-badge bg-muted"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Icon as={Layers} size="sm" className="text-muted-foreground" />
    </View>
  );
}

function taskSubtitle(task: TaskDoc, project: ProjectDoc | null, now: number): string {
  if (task.kind === 'mirror') {
    const due = taskDueMs(task);
    return [linkedMetaText(task), due ? formatDueDate(due, now) : null].filter(Boolean).join(' · ');
  }
  const id = shortTaskId(project?.key ?? '', task.number);
  const due = taskDueMs(task);
  return [id, due ? formatDueDate(due, now) : null].filter(Boolean).join(' · ');
}

type TaskListProps = {
  from: 'archived' | 'deleted';
  project: ProjectDoc | null;
  tasks: readonly TaskDoc[];
  loading: boolean;
  /** See `ListState.fromCache`. */
  fromCache: boolean;
  /** Instead of the list when there are no tasks. */
  empty: React.ReactNode;
  /** May this person restore here? Others see the list only: nothing to select for. */
  canRestore: boolean;
  role: Role | null;
  subtitle(task: TaskDoc): string;
  onOpen?(task: TaskDoc): void;
  onRestore(task: TaskDoc): void;
  /** A line above the list. */
  note?: React.ReactNode;
};

/**
 * The tasks of J9 and J10. Selecting (KD-58, ux-spec 9.9a) starts as in List: hold a row, the
 * Select button on wide windows, right-click or the screen reader action. The bar has Restore.
 */
function RestoreTaskList({
  from,
  project,
  tasks,
  loading,
  fromCache,
  empty,
  canRestore,
  role,
  subtitle,
  onOpen,
  onRestore,
  note,
}: TaskListProps) {
  const ids = from === 'archived' ? TestIds.archivedTasks : TestIds.deletedTasks;
  const words = from === 'archived' ? PS.archivedTasks : PS.deletedTasks;
  const wide = useWindowDimensions().width >= SELECT_BUTTON_AT;
  const [menuTask, setMenuTask] = React.useState<TaskDoc | null>(null);
  const keys = React.useMemo(
    () => (canRestore ? tasks.map(selectionKey) : []),
    [tasks, canRestore],
  );
  const byKey = React.useMemo(() => new Map(tasks.map((t) => [selectionKey(t), t])), [tasks]);
  const selection = useSelection(keys, keys, fromCache ? byKey : null);
  const itemOf = React.useCallback(
    (key: string): BulkTask | null => {
      const task = byKey.get(key);
      return task ? { task, project, role } : null;
    },
    [byKey, project, role],
  );
  const { active, stop } = selection;
  // The last task left (restored here or by someone else): nothing to select any more. While only
  // this device has answered, it may come back.
  const over = active && keys.length === 0 && !(canRestore && fromCache);
  React.useEffect(() => {
    if (over) stop();
  }, [over, stop]);
  // Shown from in here, so that the selection outlives a list that is empty for a moment.
  const isEmpty = !loading && tasks.length === 0 && !active;

  return (
    <SelectionContext.Provider value={selection}>
      {active ? (
        <RestoreBar
          className="mx-gutter mt-2"
          selection={selection}
          itemOf={itemOf}
          from={from}
          onRestoreOne={onRestore}
        />
      ) : canRestore && wide && !isEmpty ? (
        <View className="mx-gutter mt-2 flex-row justify-end">
          <SelectButton place={`${from}-tasks`} onPress={() => selection.start()} />
        </View>
      ) : null}
      {isEmpty ? (
        empty
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(t) => t.id}
          contentContainerClassName="py-4"
          ListHeaderComponent={note ? <>{note}</> : undefined}
          renderItem={({ item, index }) => (
            <RestoreTaskRow
              testID={ids.row(item.id)}
              actionTestID={ids.restore(item.id)}
              task={item}
              subtitle={subtitle(item)}
              index={index}
              count={tasks.length}
              onOpen={onOpen}
              onMenu={setMenuTask}
              actionLabel={words.restore}
              actionA11y={fmt(words.restoreLabel, { title: item.title })}
              actionIcon={from === 'archived' ? ArchiveRestore : RotateCcw}
              onRestore={canRestore ? onRestore : undefined}
            />
          )}
        />
      )}
      <ActionSheet
        open={menuTask !== null}
        onClose={() => setMenuTask(null)}
        title={menuTask?.title}
        actions={menuTask ? menuOf(menuTask) : []}
      />
    </SelectionContext.Provider>
  );

  function menuOf(task: TaskDoc): SheetAction[] {
    return [
      ...(onOpen
        ? [
            {
              key: 'open',
              label: BS.card.open,
              icon: ExternalLink,
              testID: ids.menuItem('open'),
              onPress: () => onOpen(task),
            },
          ]
        : []),
      {
        key: 'select',
        label: BKS.select,
        icon: CopyCheck,
        testID: ids.menuItem('select'),
        onPress: () => selection.start(selectionKey(task)),
      },
      {
        key: 'restore',
        label: words.restore,
        icon: from === 'archived' ? ArchiveRestore : RotateCcw,
        testID: ids.menuItem('restore'),
        onPress: () => onRestore(task),
      },
    ];
  }
}

type RestoreTaskRowProps = {
  task: TaskDoc;
  subtitle: string;
  index: number;
  count: number;
  testID: string;
  actionTestID: string;
  actionLabel: string;
  actionA11y: string;
  actionIcon: LucideIcon;
  onOpen?(task: TaskDoc): void;
  onMenu(task: TaskDoc): void;
  /** Absent: read-only, so no Restore and no selecting. */
  onRestore?(task: TaskDoc): void;
};

/** A task in J9 / J10. While selecting, the tick is where Restore was, so the text stays put. */
function RestoreTaskRow({
  task,
  onOpen,
  onMenu,
  onRestore,
  actionLabel,
  ...row
}: RestoreTaskRowProps) {
  const selection = React.useContext(SelectionContext);
  const key = selectionKey(task);
  const ticked = useTicked(key);
  const selectable = !!onRestore && !!selection;
  return (
    <RestoreRow
      {...row}
      title={task.title}
      leading={linkedTile(task)}
      leadingWidth={24}
      onPress={ticked === null && onOpen ? () => onOpen(task) : undefined}
      actionLabel={onRestore ? actionLabel : undefined}
      onAction={onRestore ? () => onRestore(task) : undefined}
      select={
        selectable
          ? {
              ticked,
              tickTestID: TestIds.bulk.tick(task.id),
              onStart: () => selection.start(key),
              onToggle: (range) => selection.toggle(key, range),
              onMenu: () => onMenu(task),
            }
          : undefined
      }
    />
  );
}

/** J9 Archived tasks: Owners and Members restore (unarchive), one or many; tap opens the task. */
export function ArchivedTasksScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const { data: project } = useProject(projectId);
  const { role, permissions } = useProjectRole(project);
  const { data: tasks, loading, fromCache } = useArchivedTasks(projectId);
  const [now] = React.useState(() => Date.now());
  return (
    <View testID={TestIds.archivedTasks.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.archivedTasks.title }} />
      <RestoreTaskList
        from="archived"
        project={project}
        role={role}
        tasks={tasks}
        loading={loading}
        fromCache={!!fromCache}
        empty={
          <EmptyState
            icon={Archive}
            title={PS.archivedTasks.emptyTitle}
            body={PS.archivedTasks.emptyBody}
            titleTestID={TestIds.archivedTasks.emptyTitle}
          />
        }
        canRestore={!!project && !project.archived && permissions.editTasks}
        subtitle={(t) => taskSubtitle(t, project, now)}
        onOpen={(t) => router.push(taskHref(projectId, t.id))}
        onRestore={(t) => unarchiveTask(projectId, t.id)}
      />
    </View>
  );
}

/** J10 Deleted tasks: Owners and Members restore; Viewers see the list with a footnote. */
export function DeletedTasksScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const { data: project } = useProject(projectId);
  const { role, permissions, loading: roleLoading } = useProjectRole(project);
  const { data: tasks, loading, fromCache } = useDeletedTasks(projectId);
  const timeAgo = useTimeAgo();
  const [now] = React.useState(() => Date.now());
  // Subtasks deleted with a parent come back with it: list only what was deleted directly.
  // M3: a moved task's old path (tombstone, `movedTo`) is not a deleted task (data model).
  const direct = React.useMemo(() => tasks.filter((t) => !t.deletedWith && !t.movedTo), [tasks]);
  return (
    <View testID={TestIds.deletedTasks.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.deletedTasks.title }} />
      <RestoreTaskList
        from="deleted"
        project={project}
        role={role}
        tasks={direct}
        loading={loading}
        fromCache={!!fromCache}
        empty={
          <EmptyState
            icon={Trash2}
            title={PS.deletedTasks.emptyTitle}
            body={PS.deletedTasks.emptyBody}
            titleTestID={TestIds.deletedTasks.emptyTitle}
          />
        }
        canRestore={permissions.restoreTasks}
        subtitle={(t) => {
          const deleted = millis(t.deletedAt);
          return [taskSubtitle(t, project, now), deleted ? timeAgo(deleted, now) : null]
            .filter(Boolean)
            .join(' · ');
        }}
        onRestore={(t) => restoreTask(projectId, t.id)}
        note={
          project && !roleLoading && !permissions.restoreTasks ? (
            <Text
              testID={TestIds.deletedTasks.nonOwner}
              variant="footnote"
              className="mx-8 mb-3 text-muted-foreground"
            >
              {PS.deletedTasks.nonOwner}
            </Text>
          ) : null
        }
      />
    </View>
  );
}

/** J11 Archived projects: unarchive (owner); tap opens the read-only project. */
export function ArchivedProjectsScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const { data: projects, loading } = useArchivedProjects();
  return (
    <View testID={TestIds.archivedProjects.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.archivedProjects.title }} />
      {!loading && projects.length === 0 ? (
        <EmptyState
          icon={FolderArchive}
          title={PS.archivedProjects.emptyTitle}
          body={PS.archivedProjects.emptyBody}
          titleTestID={TestIds.archivedProjects.emptyTitle}
        />
      ) : (
        <FlatList
          data={projects}
          keyExtractor={(p) => p.id}
          contentContainerClassName="py-4"
          renderItem={({ item, index }) => (
            <RestoreRow
              testID={TestIds.archivedProjects.row(item.id)}
              actionTestID={TestIds.archivedProjects.unarchive(item.id)}
              title={item.name}
              leading={<ProjectIcon name={item.name} color={item.color} avatar={item.avatar} />}
              leadingWidth={40}
              index={index}
              count={projects.length}
              onPress={() => router.push(projectHref(item.id))}
              actionLabel={item.ownerId === pid ? PS.archivedProjects.unarchive : undefined}
              actionA11y={fmt(PS.archivedProjects.unarchiveLabel, { project: item.name })}
              actionIcon={ArchiveRestore}
              onAction={item.ownerId === pid ? () => unarchiveProject(item.id) : undefined}
            />
          )}
        />
      )}
    </View>
  );
}
