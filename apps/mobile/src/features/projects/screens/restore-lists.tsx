import { Stack, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  FolderArchive,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { shortTaskId } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { GroupItem, groupPositionAt } from '@/components/row-group';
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
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { linkedMetaText } from '@/features/board/domain/linked';
import { projectHref, taskHref } from '@/features/board/navigation';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';
import { relativeTime } from '@/lib/time';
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
}: RestoreRowProps) {
  // Inset hairline from the text column: 16 padding, the leading tile and its 12 gap.
  const inset = leading ? 16 + leadingWidth + 12 : 16;
  return (
    <GroupItem position={groupPositionAt(index, count)} inset={inset}>
      <View className="min-h-14 flex-row items-center">
        <Pressable
          testID={testID}
          onPress={onPress}
          disabled={!onPress}
          role={onPress ? 'button' : undefined}
          accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
          className="min-h-14 flex-1 flex-row items-center gap-3 py-2 pl-gutter active:bg-accent"
          android_ripple={{ borderless: false }}
        >
          {leading}
          <View className="flex-1 gap-0.5">
            <Text>{title}</Text>
            {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
          </View>
        </Pressable>
        {onAction && actionLabel ? (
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

/** J9 Archived tasks: restore (unarchive) any; tap opens the task. */
export function ArchivedTasksScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const { data: project } = useProject(projectId);
  const { data: tasks, loading } = useArchivedTasks(projectId);
  const [now] = React.useState(() => Date.now());
  const canRestore = !!project && !project.archived;
  return (
    <View testID={TestIds.archivedTasks.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.archivedTasks.title }} />
      {!loading && tasks.length === 0 ? (
        <EmptyState
          icon={Archive}
          title={PS.archivedTasks.emptyTitle}
          body={PS.archivedTasks.emptyBody}
          titleTestID={TestIds.archivedTasks.emptyTitle}
        />
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(t) => t.id}
          contentContainerClassName="py-4"
          renderItem={({ item, index }) => (
            <RestoreRow
              testID={TestIds.archivedTasks.row(item.id)}
              actionTestID={TestIds.archivedTasks.restore(item.id)}
              title={item.title}
              leading={linkedTile(item)}
              leadingWidth={24}
              subtitle={taskSubtitle(item, project, now)}
              index={index}
              count={tasks.length}
              onPress={() => router.push(taskHref(projectId, item.id))}
              actionLabel={canRestore ? PS.archivedTasks.restore : undefined}
              actionA11y={fmt(PS.archivedTasks.restoreLabel, { title: item.title })}
              actionIcon={ArchiveRestore}
              onAction={canRestore ? () => unarchiveTask(projectId, item.id) : undefined}
            />
          )}
        />
      )}
    </View>
  );
}

/** J10 Deleted tasks: owner restores; others see the list read-only with a footnote. */
export function DeletedTasksScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const pid = useAuthStore((s) => s.pid);
  const { data: project } = useProject(projectId);
  const { data: tasks, loading } = useDeletedTasks(projectId);
  const [now] = React.useState(() => Date.now());
  const isOwner = !!project && project.ownerId === pid;
  // Subtasks deleted with a parent come back with it: list only what was deleted directly.
  // M3: a moved task's old path (tombstone, `movedTo`) is not a deleted task (data model).
  const direct = tasks.filter((t) => !t.deletedWith && !t.movedTo);
  return (
    <View testID={TestIds.deletedTasks.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.deletedTasks.title }} />
      {!loading && direct.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title={PS.deletedTasks.emptyTitle}
          body={PS.deletedTasks.emptyBody}
          titleTestID={TestIds.deletedTasks.emptyTitle}
        />
      ) : (
        <FlatList
          data={direct}
          keyExtractor={(t) => t.id}
          contentContainerClassName="py-4"
          ListHeaderComponent={
            !isOwner ? (
              <Text
                testID={TestIds.deletedTasks.nonOwner}
                variant="footnote"
                className="mx-8 mb-3 text-muted-foreground"
              >
                {PS.deletedTasks.nonOwner}
              </Text>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            const deleted = millis(item.deletedAt);
            return (
              <RestoreRow
                testID={TestIds.deletedTasks.row(item.id)}
                actionTestID={TestIds.deletedTasks.restore(item.id)}
                title={item.title}
                leading={linkedTile(item)}
                leadingWidth={24}
                subtitle={[
                  taskSubtitle(item, project, now),
                  deleted ? relativeTime(deleted, now) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                index={index}
                count={direct.length}
                actionLabel={isOwner ? PS.deletedTasks.restore : undefined}
                actionA11y={fmt(PS.deletedTasks.restoreLabel, { title: item.title })}
                onAction={isOwner ? () => restoreTask(projectId, item.id) : undefined}
              />
            );
          }}
        />
      )}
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
