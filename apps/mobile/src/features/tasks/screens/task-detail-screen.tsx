import { Stack, useRouter } from 'expo-router';
import {
  Archive,
  Calendar,
  CalendarClock,
  CalendarX,
  CircleAlert,
  Copy,
  Ellipsis,
  FileQuestion,
  Flag,
  ListChecks,
  ListTree,
  Pin,
  PinOff,
  Plus,
  Tag as TagIcon,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canAddSubtask } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  createTag,
  usePinLookup,
  useProject,
  useSubtasks,
  useTask,
  useTaskWriteErrors,
  useWriteErrors,
} from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { HistorySection } from '@/features/history/components/history-section';
import { fmt } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { ChecklistSection } from '../components/checklist-section';
import { DateSheet, type DateSheetHandle } from '../components/date-sheet';
import {
  DescriptionEditor,
  FormatToolbar,
  type DescriptionEditorHandle,
} from '../components/description-editor';
import { PRIORITY_META, priorityLabel } from '../components/meta';
import { OptionMenu, type MenuHandle } from '../components/option-menu';
import { PriorityMenu } from '../components/priority-menu';
import { PropertyRow } from '../components/property-row';
import { StatusMenu, StatusPill } from '../components/status-controls';
import { SubtasksSection } from '../components/subtasks-section';
import { TagPill } from '../components/tag-pill';
import { TagSheet, type TagSheetHandle } from '../components/tag-sheet';
import { CompletionCircle, PendingChip } from '../components/task-bits';
import { TitleEditor } from '../components/title-editor';
import { copyText } from '../data/clipboard';
import * as actions from '../data/task-actions';
import { dueState, formatDate, formatDateSpoken } from '../domain/dates';
import { columnOf, dueMs, startMs, taskShortId } from '../domain/task-view';
import { useNow } from '../hooks/use-now';
import { taskHref } from '../navigation';
import { taskStrings as T } from '../strings';

/**
 * T3 Task detail (push, tab bar hidden). Everything autosaves (§14.5): each change is one write
 * and one History entry. Offline edits are instant; the short ID shows "Pending" until synced.
 */
export function TaskDetailScreen({ projectId, taskId }: { projectId: string; taskId: string }) {
  const router = useRouter();
  const taskState = useTask(projectId, taskId);
  const project = useProject(projectId).data;
  const task = taskState.data;

  if (!task) {
    if (taskState.missing)
      return (
        <View testID={TestIds.task.unavailable} className="flex-1 bg-background">
          <Stack.Screen options={{ title: '', headerShown: true }} />
          <EmptyState
            icon={FileQuestion}
            title={T.detail.unavailableTitle}
            body={T.detail.unavailableBody}
            action={{ label: T.detail.goBack, onPress: () => router.back() }}
          />
        </View>
      );
    return <DetailSkeleton />;
  }
  if (task.deletedAt) return <DeletedTask task={task} project={project} />;
  return <TaskDetail task={task} project={project} />;
}

function DetailSkeleton() {
  return (
    <View
      testID={TestIds.task.skeleton}
      className="flex-1 gap-4 bg-background p-4"
      accessibilityLabel="Loading"
    >
      <Stack.Screen options={{ title: '', headerShown: true }} />
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-10 w-28 rounded-full" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </View>
  );
}

function DeletedTask({ task, project }: { task: TaskDoc; project: ProjectDoc | null }) {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const isOwner = !!project && project.ownerId === pid;
  const deletedMs = task.deletedAt?.toMillis?.() ?? null;
  const by = task.lastModifiedBy === pid ? T.detail.you : null;
  const body =
    by && deletedMs != null
      ? fmt(T.detail.deletedBody, { name: by, date: formatDate(deletedMs, nowMs) })
      : T.detail.deletedBodyUnknown;
  return (
    <View testID={TestIds.task.deletedState} className="flex-1 bg-background">
      <Stack.Screen options={{ title: '', headerShown: true }} />
      <EmptyState
        icon={Trash2}
        title={T.detail.deletedTitle}
        body={body}
        action={
          isOwner
            ? {
                label: T.detail.restore,
                testID: TestIds.task.restore,
                onPress: () => actions.restoreTask(task),
              }
            : { label: T.detail.goBack, onPress: () => router.back() }
        }
      />
    </View>
  );
}

type DetailsAdd = { subtask: number; checklist: number };

function TaskDetail({ task, project }: { task: TaskDoc; project: ProjectDoc | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();

  const subtasks = useSubtasks(task.projectId, task.id).data.filter((t) => !t.archived);
  const parent = useTask(task.projectId, task.parentId ?? null).data;
  const { tasks: pinnedTasks, pins } = usePinLookup();
  const writeErrors = useTaskWriteErrors(task.id);

  const statusMenu = React.useRef<MenuHandle>(null);
  const priorityMenu = React.useRef<MenuHandle>(null);
  const moreMenu = React.useRef<MenuHandle>(null);
  const addMenu = React.useRef<MenuHandle>(null);
  const dateSheet = React.useRef<DateSheetHandle>(null);
  const tagSheet = React.useRef<TagSheetHandle>(null);
  const editor = React.useRef<DescriptionEditorHandle>(null);

  const [editingNotes, setEditingNotes] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [addRequest, setAddRequest] = React.useState<DetailsAdd>({ subtask: 0, checklist: 0 });

  const readOnly = task.archived;
  const shortId = taskShortId(task, project);
  const column = columnOf(project, task.columnId);
  const pinned = pinnedTasks.has(`${task.projectId}/${task.id}`);
  const isOwner = !!project && project.ownerId === pid;
  const done = task.statusCategory === 'done';

  const due = dueMs(task);
  const start = startMs(task);
  const dueKind = dueState(due, nowMs, task.dueHasTime === true, done);
  const dueText = due == null ? null : formatDate(due, nowMs, task.dueHasTime === true);
  const dueSpoken =
    due == null ? T.detail.rows.add : formatDateSpoken(due, nowMs, task.dueHasTime === true);
  const tags = (task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);

  const goTask = (target: Pick<TaskDoc, 'projectId' | 'id'>) =>
    router.push(taskHref(target.projectId, target.id) as never);

  const menuOptions = [
    {
      key: 'pin',
      label: pinned ? T.detail.menu.unpin : T.detail.menu.pin,
      icon: pinned ? PinOff : Pin,
      testID: TestIds.task.menuPin,
    },
    ...(shortId
      ? [{ key: 'copy', label: T.detail.menu.copyId, icon: Copy, testID: TestIds.task.menuCopyId }]
      : []),
    ...(task.archived
      ? []
      : [
          {
            key: 'archive',
            label: T.detail.menu.archive,
            icon: Archive,
            testID: TestIds.task.menuArchive,
          },
        ]),
    {
      key: 'delete',
      label: T.detail.menu.delete,
      icon: Trash2,
      destructive: true,
      testID: TestIds.task.menuDelete,
    },
  ];

  const onMenu = (key: string) => {
    if (key === 'pin') actions.setPinned(task, !pinned, pins);
    else if (key === 'copy' && shortId) copyText(shortId);
    else if (key === 'archive') {
      actions.setArchived(task, true);
      router.back();
    } else if (key === 'delete') setConfirmDelete(true);
  };

  const depthOk = canAddSubtask(task.ancestorIds ?? []);
  const addOptions = [
    ...(subtasks.length === 0 && depthOk
      ? [{ key: 'subtask', label: T.detail.addDetailsMenu.subtask, icon: ListTree }]
      : []),
    ...((task.checklist ?? []).length === 0
      ? [{ key: 'checklist', label: T.detail.addDetailsMenu.checklist, icon: ListChecks }]
      : []),
    ...(start == null
      ? [{ key: 'start', label: T.detail.addDetailsMenu.startDate, icon: CalendarClock }]
      : []),
  ];

  const openDate = (kind: 'due' | 'start') =>
    dateSheet.current?.present({
      kind,
      valueMs: kind === 'due' ? due : start,
      hasTime: kind === 'due' ? task.dueHasTime === true : task.startHasTime === true,
      otherMs: kind === 'start' ? due : start,
    });

  const copyChanges = () =>
    copyText([task.title, task.description ?? ''].filter(Boolean).join('\n\n'));
  const dismissErrors = () => {
    const { dismiss } = useWriteErrors.getState();
    writeErrors.forEach((e) => dismiss(e.id));
  };

  return (
    <View testID={TestIds.task.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          headerShown: true,
          title: '',
          headerRight: () => (
            <Pressable
              testID={TestIds.task.more}
              onPress={() => moreMenu.current?.present()}
              className="h-12 w-12 items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={T.detail.more}
            >
              <Icon as={Ellipsis} size={24} className="text-primary" />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: insets.bottom + 32,
        }}
      >
        {/* Breadcrumb: project · short ID (or Pending) */}
        <View className="flex-row flex-wrap items-center gap-x-2">
          <Pressable
            testID={TestIds.task.breadcrumbProject}
            onPress={() =>
              router.push({
                pathname: '/project/[projectId]',
                params: { projectId: task.projectId },
              } as never)
            }
            className="min-h-12 justify-center"
            accessibilityRole="link"
            accessibilityLabel={fmt(T.detail.projectLabel, { name: project?.name ?? '' })}
          >
            <Text variant="subhead" className="text-primary">
              {project?.name ?? ''}
            </Text>
          </Pressable>
          <Text variant="subhead" className="text-muted-foreground" accessibilityElementsHidden>
            ·
          </Text>
          {shortId ? (
            <Pressable
              testID={TestIds.task.shortId}
              onLongPress={() => copyText(shortId)}
              className="min-h-12 justify-center"
              accessibilityRole="button"
              accessibilityLabel={fmt(T.detail.idLabel, { id: shortId })}
              accessibilityActions={[{ name: 'longpress', label: T.detail.menu.copyId }]}
              onAccessibilityAction={() => copyText(shortId)}
            >
              <Text
                variant="subhead"
                className="text-muted-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {shortId}
              </Text>
            </Pressable>
          ) : (
            <PendingChip testID={TestIds.task.pendingChip} />
          )}
        </View>
        {parent ? (
          <Pressable
            testID={TestIds.task.parentLink}
            onPress={() => goTask(parent)}
            className="min-h-12 justify-center"
            accessibilityRole="link"
            accessibilityLabel={fmt(T.detail.subtaskOfLabel, { title: parent.title })}
          >
            <Text variant="subhead" className="text-primary">
              {fmt(T.detail.subtaskOf, {
                id: taskShortId(parent, project) ?? '',
                title: parent.title,
              })
                .replace(/\s+/g, ' ')
                .trim()}
            </Text>
          </Pressable>
        ) : null}

        {writeErrors.length > 0 ? (
          <View
            testID={TestIds.task.syncError}
            className="mt-2 gap-2 rounded-lg bg-destructive-tint p-3"
            accessibilityRole="alert"
          >
            <View className="flex-row items-center gap-2">
              <Icon as={CircleAlert} size={18} className="text-destructive" />
              <Text className="flex-1 text-destructive">{T.detail.syncFailed}</Text>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Button variant="outline" testID={TestIds.task.syncErrorCopy} onPress={copyChanges}>
                <Text>{T.detail.copyChanges}</Text>
              </Button>
              <Button
                variant="ghost"
                testID={TestIds.task.syncErrorDismiss}
                onPress={dismissErrors}
              >
                <Text>{T.detail.dismiss}</Text>
              </Button>
            </View>
          </View>
        ) : null}

        {task.archived ? (
          <View
            testID={TestIds.task.archivedBanner}
            className="mt-2 flex-row flex-wrap items-center gap-2 rounded-lg bg-muted p-3"
          >
            <Icon as={Archive} size={18} className="text-muted-foreground" />
            <Text className="flex-1">{T.detail.archived}</Text>
            <Button
              variant="outline"
              testID={TestIds.task.unarchive}
              onPress={() => actions.setArchived(task, false)}
            >
              <Text>{T.detail.unarchive}</Text>
            </Button>
          </View>
        ) : null}

        {/* Title row */}
        <View className="mt-1 flex-row items-start gap-1">
          <View className="-ml-3">
            <CompletionCircle
              testID={TestIds.task.circle}
              category={task.statusCategory}
              title={task.title}
              disabled={readOnly || !project}
              size={28}
              onPress={() => project && actions.toggleTaskComplete(project, task)}
            />
          </View>
          <TitleEditor
            value={task.title}
            readOnly={readOnly}
            onSave={(t) => actions.renameTask(task, t)}
          />
        </View>

        {/* Status */}
        <View className="mt-2">
          <StatusPill
            column={column}
            disabled={readOnly || !project}
            onPress={() => statusMenu.current?.present()}
          />
        </View>

        {/* Properties: always Due date, Priority, Tags (change 6); Start date when set */}
        <View className="mt-4 overflow-hidden rounded-lg">
          <PropertyRow
            testID={TestIds.task.dueRow}
            icon={dueKind === 'overdue' ? CalendarX : Calendar}
            iconClassName={
              dueKind === 'overdue'
                ? 'text-destructive'
                : dueKind === 'today'
                  ? 'text-primary'
                  : undefined
            }
            label={T.detail.rows.due}
            readOnly={readOnly}
            onPress={() => openDate('due')}
            accessibilityLabel={fmt(T.date.dueLabel, {
              value:
                dueKind === 'overdue' ? fmt(T.date.overdueLabel, { value: dueSpoken }) : dueSpoken,
            })}
          >
            {dueText ? (
              <>
                <Text
                  className={
                    dueKind === 'overdue'
                      ? 'text-destructive'
                      : dueKind === 'today'
                        ? 'text-primary'
                        : undefined
                  }
                >
                  {dueText}
                </Text>
                {dueKind === 'overdue' ? (
                  <Text variant="footnote" className="text-destructive">
                    {T.detail.overdue}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text className="text-muted-foreground">{T.detail.rows.add}</Text>
            )}
          </PropertyRow>
          <PropertyRow
            testID={TestIds.task.priorityRow}
            icon={task.priority ? PRIORITY_META[task.priority].icon : Flag}
            iconClassName={task.priority ? PRIORITY_META[task.priority].fg : undefined}
            label={T.detail.rows.priority}
            readOnly={readOnly}
            onPress={() => priorityMenu.current?.present()}
            accessibilityLabel={fmt(T.priority.rowLabel, {
              value: priorityLabel(task.priority ?? null),
            })}
          >
            <Text className={task.priority ? undefined : 'text-muted-foreground'}>
              {priorityLabel(task.priority ?? null)}
            </Text>
          </PropertyRow>
          <PropertyRow
            testID={TestIds.task.tagsRow}
            icon={TagIcon}
            label={T.detail.rows.tags}
            readOnly={readOnly}
            last={start == null}
            onPress={() => tagSheet.current?.present(task.tagIds ?? [])}
            accessibilityLabel={fmt(T.tags.rowLabel, {
              value: tags.length ? tags.map((t) => t.name).join(', ') : T.detail.rows.add,
            })}
          >
            {tags.length ? (
              tags.map((t, i) => <TagPill key={`${t.name}-${i}`} tag={t} />)
            ) : (
              <Text className="text-muted-foreground">{T.detail.rows.add}</Text>
            )}
          </PropertyRow>
          {start != null ? (
            <PropertyRow
              testID={TestIds.task.startRow}
              icon={CalendarClock}
              label={T.detail.rows.start}
              readOnly={readOnly}
              last
              onPress={() => openDate('start')}
              accessibilityLabel={fmt(T.date.startLabel, {
                value: formatDateSpoken(start, nowMs, task.startHasTime === true),
              })}
            >
              <Text>{formatDate(start, nowMs, task.startHasTime === true)}</Text>
            </PropertyRow>
          ) : null}
        </View>

        {/* Description (T9) */}
        <View className="mt-4">
          <DescriptionEditor
            ref={editor}
            value={task.description ?? ''}
            readOnly={readOnly}
            onSave={(text) => actions.setDescription(task, text)}
            onEditingChange={setEditingNotes}
          />
        </View>

        {project ? (
          <SubtasksSection
            subtasks={subtasks}
            project={project}
            canAdd={depthOk}
            readOnly={readOnly}
            addRequest={addRequest.subtask}
            onOpen={goTask}
            onToggle={(sub) => actions.toggleTaskComplete(project, sub)}
            onAdd={(title) => actions.createSubtask(project, task, title, subtasks)}
          />
        ) : null}

        <ChecklistSection
          items={task.checklist ?? []}
          readOnly={readOnly}
          addRequest={addRequest.checklist}
          onAdd={(text) => actions.addChecklistItem(task, text)}
          onToggle={(id) => actions.toggleChecklistItem(task, id)}
          onEdit={(id, text) => actions.editChecklistItem(task, id, text)}
          onRemove={(id) => actions.removeChecklistItem(task, id)}
        />

        {!readOnly && addOptions.length > 0 ? (
          <Pressable
            testID={TestIds.task.addDetails}
            onPress={() => addMenu.current?.present()}
            className="mt-4 min-h-12 flex-row items-center gap-3 rounded-lg bg-card px-4 active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={T.detail.addDetails}
          >
            <Icon as={Plus} size={20} scaleWithText className="text-primary" />
            <Text className="flex-1 text-primary">{T.detail.addDetails}</Text>
          </Pressable>
        ) : null}

        <View className="mt-2">
          <HistorySection task={task} project={project} />
        </View>

        <TaskFooter task={task} pid={pid} />
      </ScrollView>

      {editingNotes ? (
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
          <FormatToolbar
            onFormat={(f) => editor.current?.format(f)}
            onDone={() => editor.current?.done()}
          />
        </KeyboardStickyView>
      ) : null}

      <StatusMenu
        ref={statusMenu}
        project={project}
        currentColumnId={task.columnId}
        onSelect={(columnId) => project && actions.changeStatus(project, task, columnId)}
      />
      <PriorityMenu
        ref={priorityMenu}
        value={task.priority ?? null}
        onSelect={(p) => actions.setPriority(task, p)}
      />
      <DateSheet
        ref={dateSheet}
        onApply={(kind, valueMs, hasTime) =>
          actions.setDate(task, kind, valueMs, hasTime, kind === 'due' ? due : start)
        }
      />
      {project ? (
        <TagSheet
          ref={tagSheet}
          tags={project.tags}
          canCreate={isOwner}
          onCreate={(name, color) => createTag(project, { name, color })}
          onApply={(ids) => actions.setTags(task, project, ids)}
        />
      ) : null}
      <OptionMenu
        ref={moreMenu}
        title={T.detail.more}
        sections={[{ options: menuOptions }]}
        testID={TestIds.task.menu}
        onSelect={onMenu}
      />
      <OptionMenu
        ref={addMenu}
        title={T.detail.addDetails}
        sections={[{ options: addOptions }]}
        testID={TestIds.task.addDetailsMenu}
        onSelect={(key) => {
          if (key === 'start') openDate('start');
          else if (key === 'subtask' || key === 'checklist')
            setAddRequest((r) => ({ ...r, [key]: r[key] + 1 }));
        }}
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{T.detail.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {[
                T.detail.deleteBody,
                subtasks.length === 1
                  ? T.detail.deleteSubtasksOne
                  : subtasks.length > 1
                    ? fmt(T.detail.deleteSubtasks, { n: subtasks.length })
                    : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel testID={TestIds.task.deleteCancel}>
              <Text>{T.detail.cancel}</Text>
            </AlertDialogCancel>
            <AlertDialogAction
              testID={TestIds.task.deleteConfirm}
              className="bg-destructive"
              onPress={() => {
                actions.deleteTask(task);
                router.back();
              }}
            >
              <Text className="text-destructive-foreground">{T.detail.deleteConfirm}</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </View>
  );
}

let footerFmt: Intl.DateTimeFormat | null = null;

function TaskFooter({ task, pid }: { task: TaskDoc; pid: string | null }) {
  const created = task.createdAt?.toMillis?.();
  if (created == null) return null;
  footerFmt ??= new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const name = task.creatorId === pid ? T.detail.you : T.detail.someone;
  return (
    <Text
      testID={TestIds.task.footer}
      variant="footnote"
      className="mt-6 text-center text-muted-foreground"
    >
      {fmt(T.detail.footer, { name, date: footerFmt.format(created) })}
    </Text>
  );
}
