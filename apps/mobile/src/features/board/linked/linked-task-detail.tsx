import { Stack, useRouter } from 'expo-router';
import {
  Calendar,
  CalendarX,
  CircleAlert,
  Copy,
  Ellipsis,
  ExternalLink,
  Layers,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  orderAtEnd,
  placeLinkedTask,
  removeLinkedTask,
  restoreTask,
  taskDueHasTime,
  taskDueMs,
  useBoardTasks,
  useComments,
  usePinLookup,
  useTask,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import type { SentenceAction } from '@/features/history/domain/history-sentences';
import { ActivitySection, type ActivityTab } from '@/features/tasks/components/activity-section';
import { Composer } from '@/features/tasks/components/comments/composer';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { PropertyRow } from '@/features/tasks/components/property-row';
import { StatusPill } from '@/features/tasks/components/status-controls';
import { PendingChip } from '@/features/tasks/components/task-bits';
import { copyText } from '@/features/tasks/data/clipboard';
import * as actions from '@/features/tasks/data/task-actions';
import { taskRights, type TaskRights } from '@/features/tasks/domain/access';
import { dueState, formatDate, formatDateSpoken } from '@/features/tasks/domain/dates';
import { columnOf } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import { usePeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { useRecentTasks } from '@/features/tasks/stores/recent-tasks';
import { fmt } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { STATUS_ICON } from '../components/meta-icons';
import {
  allowedColumnIds,
  frozenNote,
  isStopped,
  snapshotOf,
  typeName,
  wasRefused,
} from '../domain/linked';
import { LS } from '../m3-strings';
import { projectHref, taskHref } from '../navigation';

let dayFmt: Intl.DateTimeFormat | null = null;
const fmtDay = (ms: number) => {
  dayFmt ??= new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return dayFmt.format(ms);
};

/**
 * T3 for a Linked task (ux-spec 12A.6): the original's title, status and due date read-only, the
 * placement pill (allowed statuses only), "Open original", the stopped / archived / refused
 * states, a Comments thread of its own and "Remove from {project}". task-detail-screen.tsx routes
 * here when `task.kind === 'mirror'`.
 */
export function LinkedTaskDetail({
  task,
  project,
  role,
}: {
  task: TaskDoc;
  project: ProjectDoc | null;
  role: TaskRights['role'];
}) {
  if (task.deletedAt) return <RemovedLinkedTask task={task} project={project} />;
  return <LinkedTaskBody task={task} project={project} role={role} />;
}

function LinkedTaskBody({
  task,
  project,
  role,
}: {
  task: TaskDoc;
  project: ProjectDoc | null;
  role: TaskRights['role'];
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const rights = taskRights({ role, task, pid });
  const canPlace = (role === 'owner' || role === 'member') && !project?.archived;
  const snap = snapshotOf(task);
  const stopped = isStopped(task);
  const source = task.source ?? null;
  // "Open original" only for people who can read it (member there, or assigned).
  const original = useTask(source?.projectId ?? null, source?.taskId ?? null);
  const canOpenOriginal = !!original.data && !original.data.deletedAt;
  const comments = useComments(task.projectId, task.id);
  const commenterIds = React.useMemo(
    () => [...new Set(comments.data.map((c) => c.authorId))],
    [comments.data],
  );
  const memberIds = project?.memberIds ?? [];
  const directory = usePeopleDirectory([task.creatorId, ...commenterIds, ...memberIds]);
  const { tasks: pinnedTasks, pins } = usePinLookup();
  const boardTasks = useBoardTasks(canPlace ? task.projectId : null).data;
  const moreMenu = React.useRef<MenuHandle>(null);
  const placeMenu = React.useRef<MenuHandle>(null);
  const [tab, setTab] = React.useState<ActivityTab>('comments');
  const [confirmRemove, setConfirmRemove] = React.useState(false);

  React.useEffect(() => {
    useRecentTasks.getState().open({ projectId: task.projectId, taskId: task.id });
  }, [task.projectId, task.id]);

  const projectName = project?.name ?? '';
  const pinned = pinnedTasks.has(`${task.projectId}/${task.id}`);
  const column = columnOf(project, task.columnId);
  const allowed = new Set(allowedColumnIds(project?.columns ?? [], task) ?? []);
  const originalId = snap?.shortId ?? null;
  const due = taskDueMs(task);
  const hasTime = taskDueHasTime(task);
  const dueKind = dueState(due, nowMs, hasTime, task.statusCategory === 'done');
  const refused = wasRefused(task);

  const openOriginal = () => source && router.push(taskHref(source.projectId, source.taskId));
  const remove = () => {
    removeLinkedTask(task.projectId, task.id);
    router.back();
  };

  const menuOptions = [
    ...(canOpenOriginal
      ? [
          {
            key: 'original',
            label: LS.linked.openOriginal,
            icon: ExternalLink,
            testID: TestIds.linked.menuOpenOriginal,
          },
        ]
      : []),
    {
      key: 'pin',
      label: pinned ? LS.linked.unpin : LS.linked.pin,
      icon: pinned ? PinOff : Pin,
      testID: TestIds.task.menuPin,
    },
    ...(originalId
      ? [{ key: 'copy', label: LS.linked.copyId, icon: Copy, testID: TestIds.task.menuCopyId }]
      : []),
    ...(canPlace
      ? [
          {
            key: 'remove',
            label: fmt(LS.linked.removeFrom, { project: projectName }),
            icon: Trash2,
            destructive: true,
            testID: TestIds.linked.menuRemove,
          },
        ]
      : []),
  ];

  const onMenu = (key: string) => {
    if (key === 'original') openOriginal();
    else if (key === 'pin') actions.setPinned(task, !pinned, pins);
    else if (key === 'copy' && originalId) copyText(originalId);
    else if (key === 'remove') setConfirmRemove(true);
  };

  const placeOptions = (project?.columns ?? [])
    .filter((c) => allowed.has(c.id))
    .map((c) => ({
      key: c.id,
      label: c.name,
      icon: STATUS_ICON[c.category],
      checked: c.id === task.columnId,
      testID: TestIds.task.statusOption(c.id),
    }));
  const place = (columnId: string) => {
    if (!project || columnId === task.columnId) return;
    const siblings = boardTasks.filter((t) => t.columnId === columnId && t.id !== task.id);
    placeLinkedTask(project, task, columnId, orderAtEnd(siblings));
  };

  const onHistoryAction = (action: SentenceAction) => {
    if (action.kind === 'comment') setTab('comments');
    else router.push(taskHref(action.projectId, action.taskId));
  };

  const note = stopped
    ? frozenNote(task, { viewerId: pid, nameOf: directory.nameOf, formatDate: fmtDay })
    : fmt(LS.linked.note, { project: snap?.projectName ?? '' });
  const showComposer = tab === 'comments';
  const created = task.createdAt?.toMillis?.() ?? null;
  const adder = task.creatorId === pid ? LS.linked.you : directory.nameOf(task.creatorId);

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
              accessibilityLabel={LS.linked.more}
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
          paddingBottom: showComposer ? 24 : insets.bottom + 32,
        }}
      >
        {/* Breadcrumb: your project (button) · layers + the original's ID (not a button). */}
        <View className="flex-row flex-wrap items-center gap-x-2">
          <Pressable
            testID={TestIds.task.breadcrumbProject}
            onPress={() => router.push(projectHref(task.projectId))}
            className="min-h-12 justify-center"
            accessibilityRole="link"
            accessibilityLabel={projectName}
          >
            <Text variant="subhead" className="text-primary">
              {projectName}
            </Text>
          </Pressable>
          <Text variant="subhead" className="text-muted-foreground" accessibilityElementsHidden>
            ·
          </Text>
          <View className="min-h-12 flex-row items-center gap-1">
            <Icon as={Layers} size={14} scaleWithText className="text-muted-foreground" />
            {task.pending && !originalId ? (
              <PendingChip testID={TestIds.task.pendingChip} />
            ) : (
              <Text
                testID={TestIds.task.shortId}
                variant="subhead"
                className="text-muted-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {originalId ?? ''}
              </Text>
            )}
            {task.pending && originalId ? <PendingChip /> : null}
          </View>
        </View>

        {refused ? (
          <View
            testID={TestIds.linked.refused}
            className="mt-2 gap-2 rounded-lg bg-destructive-tint p-3"
            role="alert"
          >
            <View className="flex-row items-center gap-2">
              <Icon as={CircleAlert} size={18} className="text-destructive" />
              <Text className="flex-1 text-destructive">{LS.linked.refused}</Text>
            </View>
            <Button variant="ghost" testID={TestIds.linked.refusedDismiss} onPress={remove}>
              <Text>{LS.linked.dismiss}</Text>
            </Button>
          </View>
        ) : null}

        {/* Header note (replaces the one-line note) */}
        <View
          testID={stopped ? TestIds.linked.frozen : TestIds.linked.note}
          className="mt-2 gap-2 rounded-xl bg-muted p-3"
        >
          <View className="flex-row items-start gap-2">
            <Icon as={Layers} size={18} className="mt-0.5 text-muted-foreground" />
            <View className="flex-1 gap-1">
              <Text>{note}</Text>
              {snap?.archived && !stopped ? (
                <Text className="text-muted-foreground">{LS.linked.originalArchived}</Text>
              ) : null}
            </View>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {canOpenOriginal && !stopped ? (
              <Button variant="ghost" testID={TestIds.linked.openOriginal} onPress={openOriginal}>
                <Text className="text-primary">{LS.linked.openOriginal}</Text>
              </Button>
            ) : null}
            {stopped && canPlace ? (
              <Button
                variant="ghost"
                testID={TestIds.linked.removeFromNote}
                onPress={() => setConfirmRemove(true)}
              >
                <Text className="text-primary">
                  {fmt(LS.linked.removeFrom, { project: projectName })}
                </Text>
              </Button>
            ) : null}
          </View>
        </View>

        {/* Title row: layers tile in place of the circle · read-only title */}
        <View className="mt-3 flex-row items-start gap-3">
          <View
            className="mt-1 size-6 items-center justify-center rounded-md bg-muted"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Icon as={Layers} size={16} className="text-muted-foreground" />
          </View>
          <Text testID={TestIds.task.title} variant="title3" role="heading" className="flex-1">
            {task.title}
          </Text>
        </View>

        {/* Placement pill + read-only original status */}
        <View className="mt-2 gap-1">
          <StatusPill
            column={column}
            disabled={!canPlace || !project}
            onPress={() => placeMenu.current?.present()}
          />
          {snap ? (
            <View
              testID={TestIds.linked.originalStatus}
              className="flex-row items-center gap-1.5"
              accessible
              accessibilityLabel={fmt(LS.linked.originalStatus, {
                project: snap.projectName,
                status: snap.statusLabel,
              })}
            >
              <Icon
                as={STATUS_ICON[snap.statusCategory]}
                size={14}
                scaleWithText
                className="text-muted-foreground"
              />
              <Text variant="footnote" className="text-muted-foreground">
                {fmt(LS.linked.originalStatus, {
                  project: snap.projectName,
                  status: snap.statusLabel,
                })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Properties: Due date only, read-only */}
        <View className="mt-4 overflow-hidden rounded-lg">
          <PropertyRow
            testID={TestIds.linked.dueRow}
            icon={dueKind === 'overdue' ? CalendarX : Calendar}
            iconClassName={dueKind === 'overdue' ? 'text-destructive' : undefined}
            label={LS.linked.dueDate}
            readOnly
            last
            accessibilityLabel={`${LS.linked.dueDate}: ${
              due == null ? LS.linked.none : formatDateSpoken(due, nowMs, hasTime)
            }`}
          >
            <Text
              className={
                due == null
                  ? 'text-muted-foreground'
                  : dueKind === 'overdue'
                    ? 'text-destructive'
                    : undefined
              }
            >
              {due == null ? LS.linked.none : formatDate(due, nowMs, hasTime)}
            </Text>
          </PropertyRow>
        </View>

        <ActivitySection
          task={task}
          project={project}
          tab={tab}
          onTab={setTab}
          comments={comments.data}
          commentsLoading={comments.loading}
          rights={rights}
          directory={directory}
          viewerId={pid}
          onHistoryAction={onHistoryAction}
        />

        {created != null ? (
          <Text
            testID={TestIds.task.footer}
            variant="footnote"
            className="mt-6 text-center text-muted-foreground"
          >
            {fmt(LS.linked.addedBy, { name: adder, date: fmtDay(created) })}
          </Text>
        ) : null}
      </ScrollView>

      {showComposer ? (
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
          <View style={{ paddingBottom: insets.bottom }} className="bg-background">
            <Composer
              task={task}
              project={project}
              rights={rights}
              directory={directory}
              viewerId={pid}
              mentionInput={{
                viewerId: pid,
                taskOnly: false,
                assigneeIds: [],
                creatorId: task.creatorId,
                commenterIds,
                memberIds,
                contacts: [],
              }}
              onAddToProject={() => undefined}
            />
          </View>
        </KeyboardStickyView>
      ) : null}

      <OptionMenu
        ref={moreMenu}
        title={LS.linked.more}
        sections={[{ options: menuOptions }]}
        testID={TestIds.task.menu}
        onSelect={onMenu}
      />
      <OptionMenu
        ref={placeMenu}
        title={fmt(LS.linked.followsType, { type: typeName(snap?.statusCategory ?? 'open') })}
        sections={[
          {
            title: stopped
              ? undefined
              : fmt(LS.linked.followsType, { type: typeName(snap?.statusCategory ?? 'open') }),
            options: placeOptions,
          },
        ]}
        testID={TestIds.task.statusMenu}
        onSelect={place}
      />
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={fmt(LS.linked.removeTitle, { project: projectName })}
        description={fmt(LS.linked.removeBody, { original: snap?.projectName ?? '' })}
        confirmLabel={LS.linked.remove}
        cancelLabel={LS.linked.cancel}
        destructive
        confirmTestID={TestIds.linked.removeConfirm}
        cancelTestID={TestIds.linked.removeCancel}
        onConfirm={remove}
      />
    </View>
  );
}

/** Removed while open (or refused on sync): 9.6 state; the Owner can restore it. */
function RemovedLinkedTask({ task, project }: { task: TaskDoc; project: ProjectDoc | null }) {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const directory = usePeopleDirectory([task.lastModifiedBy]);
  const isOwner = !!project && project.ownerId === pid;
  const refused = wasRefused(task);
  const at = task.deletedAt?.toMillis?.() ?? null;
  const name = task.lastModifiedBy === pid ? LS.linked.you : directory.nameOf(task.lastModifiedBy);
  const body = refused
    ? LS.linked.refused
    : at != null
      ? fmt(LS.linked.removedBody, { name, project: project?.name ?? '', date: fmtDay(at) })
      : fmt(LS.linked.removedBodyUnknown, { project: project?.name ?? '' });
  return (
    <View testID={TestIds.linked.removedState} className="flex-1 bg-background">
      <Stack.Screen options={{ title: '', headerShown: true }} />
      <EmptyState
        icon={Layers}
        title={refused ? LS.linked.refused : LS.linked.removedTitle}
        body={refused ? '' : body}
        action={
          isOwner && !refused
            ? {
                label: LS.linked.restore,
                testID: TestIds.task.restore,
                onPress: () => restoreTask(task.projectId, task.id),
              }
            : {
                label: refused ? LS.linked.dismiss : LS.linked.goBack,
                testID: refused ? TestIds.linked.refusedDismiss : undefined,
                onPress: () => router.back(),
              }
        }
      />
    </View>
  );
}
