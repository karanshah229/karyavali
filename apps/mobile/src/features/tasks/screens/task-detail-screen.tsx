import { Stack, useRouter } from 'expo-router';
import {
  Archive,
  Calendar,
  CalendarClock,
  CalendarX,
  CircleAlert,
  Columns3,
  Copy,
  Ellipsis,
  Share2,
  FileQuestion,
  Flag,
  Folder,
  GitBranch,
  ListChecks,
  ListTree,
  Repeat,
  Timer,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Tag as TagIcon,
  Trash2,
  UserMinus,
  UserRound,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  canAddSubtask,
  canLogTime,
  canSetFieldValues,
  isBlocked,
  liveFieldDefs,
  showsPresence,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { STACK_AT } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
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
import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  addMembers,
  addRelation,
  createTag,
  fetchTask,
  isPermissionDenied,
  removeRelation,
  useComments,
  usePinLookup,
  useProjectAccess,
  useRelations,
  useSubtasks,
  useSubtasksAssignedToMe,
  useTask,
  useTaskWriteErrors,
  useWriteErrors,
} from '@/data';
import { opsForTask, retryMemberOp, useMemberOps } from '@/data/member-ops';
import { usePresence } from '@/data/presence';
import {
  deleteTimeLogEntry,
  editTimeLogEntry,
  logTime,
  timeLogIdOfLabel,
  useTimeLogs,
} from '@/data/time-logs';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { LinkedTaskDetail } from '@/features/board/linked/linked-task-detail';
import { isMovedTombstone, MovedTask } from '@/features/board/linked/moved-task';
import { useTaskM3 } from '@/features/board/linked/task-m3';
import { BS } from '@/features/board/strings';
import { usePeopleRows } from '@/features/contacts/hooks/use-people';
import { TaskFieldRows } from '@/features/fields/components/task-field-rows';
import type { SentenceAction } from '@/features/history/domain/history-sentences';
import { InviteBanner } from '@/features/members/components/invite-banner';
import {
  PeoplePicker,
  type PeoplePickerHandle,
  type PeoplePickerResult,
} from '@/features/members/components/people-picker';
import { resolvePeople } from '@/features/members/data/invites';
import { requestPriming } from '@/features/notifications/priming';
import { checklistText } from '@/features/share-templates/domain/templates';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { AS } from '../attachment-strings';
import { CS } from '../collab-strings';
import { ActivitySection, type ActivityTab } from '../components/activity-section';
import { AddRelationSheet, type AddRelationHandle } from '../components/add-relation-sheet';
import { AssigneesSection } from '../components/assignees-section';
import { TaskAttachmentsContext } from '../components/attachments/attachments-context';
import { AttachmentsSection } from '../components/attachments/attachments-section';
import { CoverHero } from '../components/attachments/cover-hero';
import { useAttachmentsController } from '../components/attachments/use-attachments-controller';
import { ChecklistSection } from '../components/checklist-section';
import { BlockedBadge } from '../components/collab-bits';
import { Composer } from '../components/comments/composer';
import { useTaskCompletion } from '../components/completion-gate';
import { DateSheet, type DateSheetHandle } from '../components/date-sheet';
import { DescriptionEditor, type DescriptionEditorHandle } from '../components/description-editor';
import { PRIORITY_META, priorityLabel, STATUS_META } from '../components/meta';
import { OptionMenu, type MenuHandle } from '../components/option-menu';
import { PresencePill } from '../components/presence-pill';
import { PriorityMenu } from '../components/priority-menu';
import { DETAIL_GROUP, PropertyRow, RowHairline } from '../components/property-row';
import { RelationsSection } from '../components/relations-section';
import { ShareSheet, type ShareSheetHandle } from '../components/share-sheet';
import { StatusMenu } from '../components/status-controls';
import { SubtasksSection } from '../components/subtasks-section';
import { TagPill } from '../components/tag-pill';
import { TagSheet, type TagSheetHandle } from '../components/tag-sheet';
import { CompletionCircle, PendingChip } from '../components/task-bits';
import { TimeSpentSheet, type TimeSpentSheetHandle } from '../components/time-spent-sheet';
import { TitleEditor } from '../components/title-editor';
import { assignPicked } from '../data/assign-picked';
import { copyText } from '../data/clipboard';
import * as actions from '../data/task-actions';
import { taskRights, type TaskRights } from '../domain/access';
import { type BlockerInfo } from '../domain/collab-text';
import { everyoneMode, ringArcs } from '../domain/completion-flow';
import { dueState, formatDate, formatDateSpoken } from '../domain/dates';
import { defaultActivityTab } from '../domain/mention-people';
import { existingRelation, type RelationGroupKey } from '../domain/relation-view';
import { repeatsLine } from '../domain/repeat';
import { columnOf, dueMs, startMs, taskShortId } from '../domain/task-view';
import { formatDuration, spokenDuration } from '../domain/time-spent';
import { taskDeepLink, type ShareRecipient } from '../domain/whatsapp-message';
import { useNow } from '../hooks/use-now';
import { useOutsideTapReporter } from '../hooks/use-outside-tap';
import { usePasteAttachments } from '../hooks/use-paste-attachments';
import { usePeopleDirectory } from '../hooks/use-people-directory';
import { m3Strings as M3 } from '../m3-strings';
import { taskHref } from '../navigation';
import { shareStrings as SS } from '../share-strings';
import { draftKey, useDraft } from '../stores/comment-drafts';
import { useRecentTasks } from '../stores/recent-tasks';
import { taskStrings as T } from '../strings';

import type { TaskDraftFields } from '../domain/task-draft';

/**
 * T3 Task detail (push, tab bar hidden). Everything autosaves (§14.5): each change is one write
 * and one History entry. Offline edits are instant; the short ID shows "Pending" until synced.
 *
 * M2a: rights come from live listeners (role, assignees; E41): Owner and Members edit, assigned
 * people (task-only or Viewers) work on the task, unassigned Viewers read (12.1). Assignees and
 * completion mode, relations with the Blocked badge, "Comments · History" with a composer.
 */
export function TaskDetailScreen({
  projectId,
  taskId,
  focusFieldId,
}: {
  projectId: string;
  taskId: string;
  /** M4: Table → T3 with this Text / Number field focused (12B.6). */
  focusFieldId?: string | null;
}) {
  const router = useRouter();
  const taskState = useTask(projectId, taskId);
  const access = useProjectAccess(projectId);
  const task = taskState.data;

  // Access lost while open (removed, unassigned): the task listener is refused (12.4.10).
  if (!task || isPermissionDenied(taskState.error)) {
    if (taskState.missing || isPermissionDenied(taskState.error))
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
  // M3 (mobile-m3-board): a moved task's old path follows it; Linked tasks have their own T3.
  if (isMovedTombstone(task)) return <MovedTask task={task} />;
  if (task.kind === 'mirror')
    return <LinkedTaskDetail task={task} project={access.project} role={access.role} />;
  if (task.deletedAt) return <DeletedTask task={task} project={access.project} />;
  return (
    <TaskDetail
      task={task}
      project={access.project}
      role={access.role}
      focusFieldId={focusFieldId ?? null}
    />
  );
}

export function DetailSkeleton() {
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
  const draft = useDraft(draftKey(task.projectId, task.id));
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
      {draft.text.trim() ? (
        <View className="items-center pb-8">
          <Button
            variant="outline"
            testID={TestIds.taskCollab.copyComment}
            onPress={() => copyText(draft.text)}
          >
            <Text>{CS.changedWhileOpen.copyComment}</Text>
          </Button>
        </View>
      ) : null}
    </View>
  );
}

type DetailsAdd = { subtask: number; checklist: number };

/**
 * New task (D7/D8): T3 shows a draft until the task is written. Rows change the draft, the title
 * save creates the task, and the sections that need a task (subtasks, checklist, relations,
 * attachments, Comments / History) appear once it exists. Add details offers only Tags until then.
 */
export type TaskDraftController = {
  saveTitle(title: string): void;
  set(patch: Partial<Omit<TaskDraftFields, 'projectId' | 'assignees'>>): void;
  setProject(projectId: string): void;
  pickAssignees(result: PeoplePickerResult): void;
  /** Projects the draft can go to. */
  projects: readonly ProjectDoc[];
  /** Line above them: still loading, or no other project to pick (KD-2). */
  projectsNote: string | null;
  /** The Project menu. While it is open the draft is not written (KD-2). */
  projectMenuOpen: boolean;
  setProjectMenuOpen(open: boolean): void;
  /** The project is archived, so nothing can be saved there (KD-2). `unarchive`: Owner only. */
  archived: { text: string; unarchive: (() => void) | null } | null;
};

export function TaskDetail({
  task,
  project,
  role,
  focusFieldId = null,
  draft = null,
  onAddAnother,
}: {
  task: TaskDoc;
  project: ProjectDoc | null;
  role: TaskRights['role'];
  focusFieldId?: string | null;
  draft?: TaskDraftController | null;
  /** New-task screen: after creation, a header "+" opens the next new task (same context). */
  onAddAnother?: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const rights = taskRights({ role, task, pid });
  const taskOnly = rights.taskOnlyView;

  const allSubtasks = useSubtasks(task.projectId, taskOnly ? null : task.id).data;
  const mySubtasks = useSubtasksAssignedToMe(task.projectId, task.id, taskOnly).data;
  const subtasks = (taskOnly ? mySubtasks : allSubtasks).filter((t) => !t.archived);
  const parent = useTask(task.projectId, taskOnly ? null : (task.parentId ?? null)).data;
  const { tasks: pinnedTasks, pins } = usePinLookup();
  const taskWriteErrors = useTaskWriteErrors(task.id);
  const writeErrors = taskWriteErrors.filter(
    (e) => e.label !== 'Send comment' && timeLogIdOfLabel(e.label) === null,
  );
  const comments = useComments(task.projectId, task.id);
  const relationsState = useRelations(task.projectId, task.id);
  const relations = relationsState.data;
  const completion = useTaskCompletion();
  const memberOps = useMemberOps((st) => st.ops);

  const commenterIds = React.useMemo(
    () => [...new Set(comments.data.map((c) => c.authorId))],
    [comments.data],
  );
  const memberIds = taskOnly ? [] : (project?.memberIds ?? []);
  const peopleRows = usePeopleRows();
  const mentionContacts = React.useMemo(
    () =>
      peopleRows
        .filter((r) => !!r.match?.personId)
        .map((r) => ({
          personId: r.match?.personId as string,
          name: r.displayName,
          avatarUrl: r.avatarUrl,
          onApp: r.onKaryavali,
        })),
    [peopleRows],
  );
  const directory = usePeopleDirectory([
    ...task.assigneeIds,
    task.creatorId,
    ...commenterIds,
    ...memberIds,
  ]);

  const statusMenu = React.useRef<MenuHandle>(null);
  const priorityMenu = React.useRef<MenuHandle>(null);
  const moreMenu = React.useRef<MenuHandle>(null);
  const addMenu = React.useRef<MenuHandle>(null);
  const dateSheet = React.useRef<DateSheetHandle>(null);
  const tagSheet = React.useRef<TagSheetHandle>(null);
  const editor = React.useRef<DescriptionEditorHandle>(null);
  const picker = React.useRef<PeoplePickerHandle>(null);
  const relationSheet = React.useRef<AddRelationHandle>(null);
  const shareSheet = React.useRef<ShareSheetHandle>(null);
  const timeSheet = React.useRef<TimeSpentSheetHandle>(null);
  const scroll = React.useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const relationsY = React.useRef(0);
  const blockers = React.useRef(new Map<string, BlockerInfo | null>());

  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [confirmUnassign, setConfirmUnassign] = React.useState(false);
  const { confirm, element: confirmElement } = useConfirm();
  const [addRequest, setAddRequest] = React.useState<DetailsAdd>({ subtask: 0, checklist: 0 });
  // M2b attachments (12.4.5): grid, cover, comment thumbnails and the T14 viewer.
  const [attachAdding, setAttachAdding] = React.useState(false);
  const attachments = useAttachmentsController({
    task,
    rights,
    viewerId: pid,
    directory,
    onShowComment: () => setTabChoice('comments'),
  });
  // KD-8: images pasted into the notes become attachments (Owners and Members, as the grid).
  const pasteAttachments = usePasteAttachments(rights.edit ? task : null);
  const [tabChoice, setTabChoice] = React.useState<ActivityTab | null>(null);
  const [highlight, setHighlight] = React.useState<{
    group?: RelationGroupKey;
    relationId?: string;
    at: number;
  } | null>(null);

  React.useEffect(() => {
    if (task.id) useRecentTasks.getState().open({ projectId: task.projectId, taskId: task.id });
  }, [task.projectId, task.id]);

  const tab: ActivityTab =
    tabChoice ??
    defaultActivityTab({
      commentCount: comments.data.length,
      viewerId: pid,
      assigneeIds: task.assigneeIds,
      memberCount: project?.memberIds.length ?? 1,
    });

  const shortId = taskShortId(task, project);
  // M3 ⋯ section (Move / Make a copy / Show in another project), T15, T16, T19 (12A.18).
  const m3 = useTaskM3({
    task,
    project,
    canEdit: rights.access === 'full',
    taskOnly,
    shortId,
    parentShortId: parent ? taskShortId(parent, project) : null,
    nameOf: (id) => directory.person(id).name,
  });
  const readOnly = !rights.edit || m3.moving;
  // M4 custom fields (12B.5): Owners and Members set values; Viewers and task-only people read.
  const hasFields = !draft && !!project && liveFieldDefs(project.fieldDefs).length > 0;
  const fieldsEditable = canSetFieldValues(role) && !task.archived && !m3.moving;
  const column = columnOf(project, task.columnId);
  const pinned = pinnedTasks.has(`${task.projectId}/${task.id}`);
  const isOwner = rights.isOwner;
  const done = task.statusCategory === 'done';
  const blocked = isBlocked(task);
  const onlyOwn = rights.onlyOwnCompletion;

  const due = dueMs(task);
  const start = startMs(task);
  const dueKind = dueState(due, nowMs, task.dueHasTime === true, done);
  const dueText = due == null ? null : formatDate(due, nowMs, task.dueHasTime === true);
  const dueSpoken =
    due == null ? T.detail.rows.add : formatDateSpoken(due, nowMs, task.dueHasTime === true);
  const tags = (task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);

  // ---- M3 (mobile-m3-task): time spent, repeat, presence (12A.13, 12A.14, 12A.16) ----
  const linked = task.kind === 'mirror';
  const recurrence = linked ? null : (task.recurrence ?? null);
  const timeLogged = task.timeLoggedMinutes ?? 0;
  const mayLogTime = canLogTime({
    role: rights.role,
    isAssignee: rights.isAssignee,
    task,
    projectArchived: project?.archived === true,
  });
  const showTimeRow = !linked && timeLogged > 0;
  const [timeOpened, setTimeOpened] = React.useState(false);
  const timeLogs = useTimeLogs(task.projectId, timeOpened && !linked ? task.id : null);
  const timeErrorIds = new Set(
    taskWriteErrors.map((e) => timeLogIdOfLabel(e.label)).filter((id): id is string => !!id),
  );
  const openTime = () => {
    setTimeOpened(true);
    timeSheet.current?.present();
  };
  const hereNow = usePresence({
    projectId: task.projectId,
    taskId: task.id,
    personId: pid,
    enabled:
      !!pid &&
      !draft &&
      showsPresence({
        projectMemberCount: project?.memberIds.length ?? 1,
        assigneeIds: task.assigneeIds,
        me: pid,
      }),
  });
  const repeatEditable = rights.edit && !linked;

  const goTask = (target: Pick<TaskDoc, 'projectId' | 'id'>) =>
    router.push(taskHref(target.projectId, target.id) as never);
  const resolveBlocker = (id: string) => blockers.current.get(id) ?? null;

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
    ...(rights.unassignSelf
      ? [
          {
            key: 'unassign',
            label: CS.unassign.menu,
            icon: UserMinus,
            testID: TestIds.taskCollab.menuUnassignMe,
          },
        ]
      : []),
    ...(task.archived || rights.access !== 'full'
      ? []
      : [
          {
            key: 'archive',
            label: T.detail.menu.archive,
            icon: Archive,
            testID: TestIds.task.menuArchive,
          },
        ]),
    ...(rights.access === 'full'
      ? [
          {
            key: 'delete',
            label: T.detail.menu.delete,
            icon: Trash2,
            destructive: true,
            testID: TestIds.task.menuDelete,
          },
        ]
      : []),
  ];

  const onMenu = (key: string) => {
    if (key === 'pin') actions.setPinned(task, !pinned, pins);
    else if (key === 'copy' && shortId) copyText(shortId);
    else if (key === 'unassign') setConfirmUnassign(true);
    else if (key === 'archive')
      // D15: Archive asks first.
      confirm({
        title: BS.archiveTask.title,
        description: BS.archiveTask.body,
        confirmLabel: BS.archiveTask.confirm,
        confirmTestID: TestIds.taskMenu.archiveConfirm,
        onConfirm: () => {
          actions.setArchived(task, true);
          router.back();
        },
      });
    else if (key === 'delete') setConfirmDelete(true);
  };

  const depthOk = canAddSubtask(task.ancestorIds ?? []);
  // KD-4: Tags is in Add details; the row shows once the task has tags, like Start date.
  const hasTags = tags.length > 0;
  const addOptions = [
    ...(!hasTags && project
      ? [
          {
            key: 'tags',
            label: T.detail.rows.tags,
            icon: TagIcon,
            testID: TestIds.task.addDetailsTags,
          },
        ]
      : []),
    ...(subtasks.length === 0 && depthOk
      ? [{ key: 'subtask', label: T.detail.addDetailsMenu.subtask, icon: ListTree }]
      : []),
    ...((task.checklist ?? []).length === 0
      ? [{ key: 'checklist', label: T.detail.addDetailsMenu.checklist, icon: ListChecks }]
      : []),
    ...(start == null
      ? [{ key: 'start', label: T.detail.addDetailsMenu.startDate, icon: CalendarClock }]
      : []),
    ...(rights.editRelations
      ? [{ key: 'relation', label: CS.relations.addDetailsItem, icon: GitBranch }]
      : []),
    ...(rights.edit && attachments.attachments.length === 0 && !attachAdding
      ? [{ key: 'attachment', label: AS.section.addDetailsItem, icon: Paperclip }]
      : []),
    ...(mayLogTime && !showTimeRow
      ? [
          {
            key: 'time',
            label: M3.time.addDetailsItem,
            icon: Timer,
            testID: TestIds.timeSpent.addDetails,
          },
        ]
      : []),
    ...(repeatEditable && !recurrence
      ? [
          {
            key: 'repeat',
            label: M3.repeat.addDetailsItem,
            icon: Repeat,
            testID: TestIds.repeat.addDetails,
          },
        ]
      : []),
  ];
  // Assigned Viewers and task-only people can log time though they don't edit (12A.1).
  // A new task's draft holds only Tags of these; the rest are offered once it is written.
  const detailsOptions = (
    readOnly ? addOptions.filter((o) => o.key === 'time') : addOptions
  ).filter((o) => !draft || o.key === 'tags');

  const openDate = (kind: 'due' | 'start', page: 'root' | 'repeat' = 'root') =>
    dateSheet.current?.present({
      kind,
      valueMs: kind === 'due' ? due : start,
      hasTime: kind === 'due' ? task.dueHasTime === true : task.startHasTime === true,
      otherMs: kind === 'start' ? due : start,
      repeat:
        linked || draft
          ? undefined
          : { current: recurrence, taskId: task.id, editable: repeatEditable },
      page,
    });

  const copyChanges = () =>
    copyText([task.title, task.description ?? ''].filter(Boolean).join('\n\n'));
  const dismissErrors = () => {
    const { dismiss } = useWriteErrors.getState();
    writeErrors.forEach((e) => dismiss(e.id));
  };

  const openPicker = () =>
    project &&
    picker.current?.present({
      mode: 'assign',
      projectId: project.id,
      projectName: project.name,
      personal: project.personal,
      isOwner,
      initialIds: task.assigneeIds,
    });

  const pendingAssignees = opsForTask(memberOps, task.id);

  const onPicked = (result: PeoplePickerResult) => {
    if (result.mode !== 'assign') return;
    if (draft) {
      draft.pickAssignees(result);
      return;
    }
    // Known people are written at once; numbers not on Karyavali yet queue until online (F2).
    assignPicked(task, project?.memberIds ?? [], result, {
      setAssignees: actions.setAssignees,
      resolve: resolvePeople,
      latestTask: () => fetchTask(task.projectId, task.id),
    });
    // F6 (M2b): the first time you assign someone else, offer notifications for their replies.
    const other = result.added.find((p) => p.personId !== pid);
    if (other) requestPriming('assign', other.name);
  };

  const showBlockedBy = () => {
    scroll.current?.scrollTo({ y: Math.max(0, relationsY.current - 16), animated: true });
    setHighlight({ group: 'blocked_by', at: Date.now() });
  };

  const onHistoryAction = (action: SentenceAction) => {
    if (action.kind === 'comment') setTabChoice('comments');
    else goTask({ projectId: action.projectId, id: action.taskId });
  };

  const taskLabel = (id: string) => blockers.current.get(id)?.shortId ?? null;
  const ring = everyoneMode(task)
    ? {
        arcs: ringArcs(task, pid),
        label: fmt(CS.assignees.progressLabel, {
          n: ringArcs(task, pid).filter((a) => a.done).length,
          m: ringArcs(task, pid).length,
        }),
        testID: TestIds.taskCollab.progressRing,
      }
    : null;

  // T11 Share on WhatsApp (12.6): everyone who can open the task may share it.
  const shareRecipients: ShareRecipient[] = task.assigneeIds
    .filter((id) => id !== pid)
    .map((id) => {
      const p = directory.person(id);
      return { personId: id, name: p.name, phoneE164: p.phoneE164, dormant: p.dormant };
    });
  const shareInfo = {
    title: task.title,
    shortId,
    projectName: project?.name ?? null,
    dueText,
    priorityLabel: task.priority ? priorityLabel(task.priority) : null,
    statusName: column?.name ?? null,
    description: task.description ?? null,
    blockedBy: [],
    checklistText: checklistText(task.checklist),
  };
  // Read when the sheet opens (blocker titles are collected by the Relations section).
  const shareBlockedBy = () =>
    (task.openBlockerIds ?? [])
      .map((id) => blockers.current.get(id)?.title)
      .filter((t): t is string => !!t);

  const unassignBody = taskOnly ? CS.unassign.taskOnly : CS.unassign.member;
  // F-4d ix(b), xii: taps outside the notes / checklist field end editing.
  const outsideTap = useOutsideTapReporter();
  useDocumentTitle(task.title || T.newTask.newTask);
  const statusCategory = column?.category ?? 'open';
  const statusMeta = STATUS_META[statusCategory];
  const statusName = column?.name ?? statusMeta.label;
  // KD-2 (owner, 2026-12-18): the Personal project is named, like everywhere else.
  const projectName = project?.name ?? '';

  const coverId = attachments.coverId;
  const coverAttachment = coverId
    ? attachments.attachments.find((a) => a.id === coverId)
    : undefined;

  return (
    <TaskAttachmentsContext.Provider value={attachments.context}>
      <View
        testID={onAddAnother ? TestIds.newTask.screen : TestIds.task.screen}
        className="flex-1 bg-background"
        {...outsideTap}
      >
        <Stack.Screen
          options={{
            headerShown: true,
            title: '',
            headerTitle: () => (
              <PresencePill people={hereNow} person={(id) => directory.person(id)} />
            ),
            headerRight: () =>
              draft ? null : (
                <View className="flex-row items-center">
                  {onAddAnother ? (
                    <Pressable
                      testID={TestIds.newTask.addAnother}
                      onPress={onAddAnother}
                      className="h-12 w-12 items-center justify-center"
                      accessibilityRole="button"
                      accessibilityLabel={T.newTask.addAnother}
                    >
                      <Icon as={Plus} size={24} className="text-primary" />
                    </Pressable>
                  ) : null}
                  <Pressable
                    testID={TestIds.taskShare}
                    onPress={() => shareSheet.current?.present()}
                    className="h-12 w-12 items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={SS.button}
                  >
                    <Icon as={Share2} size={22} className="text-primary" />
                  </Pressable>
                  <Pressable
                    testID={TestIds.task.more}
                    onPress={() => moreMenu.current?.present()}
                    className="h-12 w-12 items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={T.detail.more}
                  >
                    <Icon as={Ellipsis} size={24} className="text-primary" />
                  </Pressable>
                </View>
              ),
          }}
        />
        {/*
          Keeps the focused field above the keyboard (Add details → Checklist / Subtask inputs,
          the notes box and the comment composer at the end of Comments).
        */}
        <KeyboardAwareScrollView
          ref={scroll}
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: insets.bottom + 32,
          }}
        >
          {/* Cover hero (12.4.5): above the breadcrumb, scrolls away with the content. */}
          {coverAttachment ? (
            <CoverHero
              projectId={task.projectId}
              taskId={task.id}
              attachmentId={coverAttachment.id}
              localUri={attachments.outbox[coverAttachment.id]?.fileUri ?? null}
              onPress={() => attachments.openViewer(coverAttachment.id)}
            />
          ) : null}
          {/*
            Breadcrumb: project · short ID (or Pending). Plain text for task-only people. A new
            task's draft has neither yet (F-4d ii): it appears once the task is written.
          */}
          {draft ? null : (
            <View className="flex-row flex-wrap items-center gap-x-2">
              {taskOnly ? (
                <View className="min-h-12 justify-center">
                  <Text variant="subhead" className="text-muted-foreground">
                    {project?.name ?? ''}
                  </Text>
                </View>
              ) : (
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
              )}
              <Text variant="subhead" className="text-muted-foreground" accessibilityElementsHidden>
                ·
              </Text>
              {shortId ? (
                <Pressable
                  testID={TestIds.task.shortId}
                  onLongPress={() => copyText(shortId)}
                  // min-w-12: short ids such as "ME-4" are narrower than a 48 dp target.
                  className="min-h-12 min-w-12 justify-center"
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
          )}
          {taskOnly ? (
            <View
              testID={TestIds.taskCollab.accessNote}
              className="flex-row items-center gap-1.5 pb-1"
            >
              <Icon as={UserRound} size={14} scaleWithText className="text-muted-foreground" />
              <Text variant="footnote" className="flex-1 text-muted-foreground">
                {CS.taskOnly.note}
              </Text>
            </View>
          ) : null}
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

          {m3.banner}

          {writeErrors.length > 0 ? (
            <View
              testID={TestIds.task.syncError}
              className="mt-2 gap-2 rounded-group bg-destructive-tint p-3"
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
              className="mt-2 flex-row flex-wrap items-center gap-2 rounded-group bg-muted p-3"
            >
              <Icon as={Archive} size={18} className="text-muted-foreground" />
              <Text className="flex-1">{T.detail.archived}</Text>
              {rights.access === 'full' ? (
                <Button
                  variant="outline"
                  testID={TestIds.task.unarchive}
                  onPress={() => actions.setArchived(task, false)}
                >
                  <Text>{T.detail.unarchive}</Text>
                </Button>
              ) : null}
            </View>
          ) : null}

          {draft?.archived ? <DraftArchivedNotice {...draft.archived} /> : null}

          {/* Title row: circle (ring in Everyone completes) + title */}
          <View className="mt-1 flex-row items-start gap-1">
            <View className="-ml-3">
              <CompletionCircle
                testID={TestIds.task.circle}
                category={task.statusCategory}
                title={task.title}
                disabled={!rights.changeStatus || !project || !!draft}
                size={28}
                ring={ring}
                onPress={() =>
                  project &&
                  completion.toggle(project, task, {
                    onlyOwnCompletion: onlyOwn,
                    resolveBlocker,
                  })
                }
              />
            </View>
            <TitleEditor
              value={task.title}
              readOnly={readOnly}
              draft={!!draft}
              placeholder={draft ? T.newTask.titlePlaceholder : undefined}
              onSave={(t) => (draft ? draft.saveTitle(t) : actions.renameTask(task, t))}
            />
          </View>

          {/*
            Properties (F-4d iii, xiii): Status, Project, Assignees, Due date, Priority (always),
            then Tags, custom fields, Start date and Time spent when set (Tags from Add details,
            KD-4).
          */}
          <View className={cn('mt-4', DETAIL_GROUP)}>
            <PropertyRow
              testID={TestIds.task.statusPill}
              icon={Columns3}
              label={T.detail.rows.status}
              readOnly={!rights.changeStatus || !project}
              onPress={() => statusMenu.current?.present()}
              accessibilityLabel={fmt(T.status.label, { name: statusName })}
            >
              <Text>{statusName}</Text>
              {blocked ? (
                <BlockedBadge
                  testID={TestIds.taskCollab.blockedBadge}
                  count={task.openBlockerCount ?? 1}
                  onPress={showBlockedBy}
                />
              ) : null}
            </PropertyRow>
            <PropertyRow
              testID={TestIds.task.projectRow}
              icon={Folder}
              label={T.detail.project}
              readOnly={draft ? false : !m3.canMove || m3.moving}
              onPress={draft ? () => draft.setProjectMenuOpen(true) : m3.startMove}
              accessibilityLabel={fmt(T.detail.projectRowLabel, { name: projectName })}
            >
              <Text>{projectName}</Text>
            </PropertyRow>
            <AssigneesSection
              task={task}
              rights={rights}
              directory={directory}
              viewerId={pid}
              onOpenPicker={openPicker}
              onSetMode={(mode) =>
                draft
                  ? draft.set({ completionMode: mode })
                  : project && actions.setCompletionMode(project, task, mode)
              }
              pending={pendingAssignees}
              onRetryPending={retryMemberOp}
              onMarkPart={(isDone) =>
                !draft &&
                project &&
                completion.markPart(project, task, isDone, {
                  onlyOwnCompletion: onlyOwn,
                  resolveBlocker,
                })
              }
            />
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
                  dueKind === 'overdue'
                    ? fmt(T.date.overdueLabel, { value: dueSpoken })
                    : dueSpoken,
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
                  {recurrence && !done ? (
                    <Icon as={Repeat} size={14} className="text-muted-foreground" />
                  ) : null}
                  {dueKind === 'overdue' ? (
                    <Text variant="footnote" className="text-destructive">
                      {T.detail.overdue}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text className="text-muted-foreground">
                  {readOnly ? T.detail.rows.none : T.detail.rows.add}
                </Text>
              )}
            </PropertyRow>
            {recurrence && !done ? (
              <Pressable
                testID={TestIds.repeat.taskLine}
                onPress={() => openDate('due', 'repeat')}
                disabled={!repeatEditable}
                className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2 active:bg-accent"
                accessibilityRole="button"
                accessibilityState={{ disabled: !repeatEditable }}
              >
                <Icon as={Repeat} size="md" scaleWithText className="text-muted-foreground" />
                <Text variant="subhead" className="flex-1 text-muted-foreground">
                  {repeatsLine(recurrence)}
                </Text>
                <RowHairline />
              </Pressable>
            ) : null}
            {recurrence && done && !recurrence.lastOne ? (
              <NextOccurrenceLine
                projectId={task.projectId}
                nextTaskId={recurrence.nextTaskId}
                waiting={task.pending || task.fromCache}
                projectKey={project?.key ?? null}
                nowMs={nowMs}
                onOpen={(id) => goTask({ projectId: task.projectId, id })}
              />
            ) : null}
            <PropertyRow
              testID={TestIds.task.priorityRow}
              icon={task.priority ? PRIORITY_META[task.priority].icon : Flag}
              iconClassName={task.priority ? PRIORITY_META[task.priority].fg : undefined}
              label={T.detail.rows.priority}
              readOnly={readOnly}
              last={!hasTags && start == null && !showTimeRow && !hasFields}
              onPress={() => priorityMenu.current?.present()}
              accessibilityLabel={fmt(T.priority.rowLabel, {
                value: priorityLabel(task.priority ?? null),
              })}
            >
              <Text className={task.priority ? undefined : 'text-muted-foreground'}>
                {priorityLabel(task.priority ?? null)}
              </Text>
            </PropertyRow>
            {hasTags ? (
              <PropertyRow
                testID={TestIds.task.tagsRow}
                icon={TagIcon}
                label={T.detail.rows.tags}
                readOnly={readOnly}
                last={start == null && !showTimeRow && !hasFields}
                onPress={() => tagSheet.current?.present(task.tagIds ?? [])}
                accessibilityLabel={fmt(T.tags.rowLabel, {
                  value: tags.map((t) => t.name).join(', '),
                })}
              >
                {tags.map((t, i) => (
                  <TagPill key={`${t.name}-${i}`} tag={t} />
                ))}
              </PropertyRow>
            ) : null}
            {project && hasFields ? (
              <TaskFieldRows
                project={project}
                task={task}
                editable={fieldsEditable}
                last={start == null && !showTimeRow}
                focusFieldId={focusFieldId}
              />
            ) : null}
            {start != null ? (
              <PropertyRow
                testID={TestIds.task.startRow}
                icon={CalendarClock}
                label={T.detail.rows.start}
                readOnly={readOnly}
                last={!showTimeRow}
                onPress={() => openDate('start')}
                accessibilityLabel={fmt(T.date.startLabel, {
                  value: formatDateSpoken(start, nowMs, task.startHasTime === true),
                })}
              >
                <Text>{formatDate(start, nowMs, task.startHasTime === true)}</Text>
              </PropertyRow>
            ) : null}
            {showTimeRow ? (
              <PropertyRow
                testID={TestIds.timeSpent.row}
                icon={Timer}
                label={M3.time.row}
                last
                onPress={openTime}
                accessibilityLabel={fmt(M3.time.rowLabel, { value: spokenDuration(timeLogged) })}
              >
                <Text>{formatDuration(timeLogged)}</Text>
              </PropertyRow>
            ) : null}
          </View>

          {/*
            Add details sits right under the properties, before the notes (KD-28): what it adds
            first (Tags, Start date, Time spent) shows as rows just above it.
          */}
          {detailsOptions.length > 0 ? (
            <Pressable
              testID={TestIds.task.addDetails}
              onPress={() => addMenu.current?.present()}
              className="mt-4 min-h-12 flex-row items-center gap-3 rounded-group bg-card px-gutter active:bg-accent"
              accessibilityRole="button"
              accessibilityLabel={T.detail.addDetails}
            >
              <Icon as={Plus} size="md" scaleWithText className="text-primary" />
              <Text className="flex-1 text-primary">{T.detail.addDetails}</Text>
            </Pressable>
          ) : null}

          {/* Not-on-Karyavali invite banner (mobile-people, 12.4.3) */}
          {draft ? null : (
            <View className="mt-3">
              <InviteBanner
                taskId={task.id}
                taskTitle={task.title}
                assigneeIds={task.assigneeIds}
                onSendWhatsApp={(ids) => shareSheet.current?.present({ only: ids })}
              />
            </View>
          )}

          {/* Description (T9) */}
          <View className="mt-4">
            <DescriptionEditor
              ref={editor}
              value={task.description ?? ''}
              readOnly={readOnly}
              onPasteFiles={draft || readOnly ? undefined : pasteAttachments}
              onSave={(text) =>
                draft ? draft.set({ description: text }) : actions.setDescription(task, text)
              }
            />
          </View>

          {project && !draft ? (
            <SubtasksSection
              subtasks={subtasks}
              project={project}
              canAdd={depthOk}
              readOnly={readOnly}
              canToggle={rights.changeStatus}
              counts={
                taskOnly && task.subtaskCount != null
                  ? { done: task.subtaskDoneCount ?? 0, total: task.subtaskCount }
                  : null
              }
              hidden={
                taskOnly && (task.subtaskCount ?? 0) > subtasks.length ? (
                  <Text
                    testID={TestIds.taskCollab.hiddenSubtasks}
                    variant="subhead"
                    className="px-4 py-3 text-muted-foreground"
                  >
                    {plural((task.subtaskCount ?? 0) - subtasks.length, {
                      one: CS.taskOnly.hiddenSubtasksOne,
                      other: CS.taskOnly.hiddenSubtasks,
                    })}
                  </Text>
                ) : null
              }
              addRequest={addRequest.subtask}
              onOpen={goTask}
              onToggle={(sub) => completion.toggle(project, sub, { onlyOwnCompletion: taskOnly })}
              onAdd={(title) => actions.createSubtask(project, task, title, subtasks)}
            />
          ) : null}

          {draft ? null : (
            <ChecklistSection
              items={task.checklist ?? []}
              readOnly={readOnly}
              canTick={rights.tickChecklist}
              addRequest={addRequest.checklist}
              onAdd={(text) => actions.addChecklistItem(task, text)}
              onToggle={(id) => actions.toggleChecklistItem(task, id)}
              onEdit={(id, text) => actions.editChecklistItem(task, id, text)}
              onRemove={(id) => actions.removeChecklistItem(task, id)}
              onDeleteAll={() => actions.deleteChecklist(task)}
            />
          )}

          {draft ? null : (
            <RelationsSection
              task={task}
              project={project}
              relations={relations}
              canEdit={rights.editRelations}
              highlight={highlight}
              onOpen={goTask}
              onRemove={(id) => removeRelation(task, id)}
              onAdd={() => relationSheet.current?.present()}
              onResolve={(id, info) => blockers.current.set(id, info)}
              onLayout={(y) => {
                relationsY.current = y;
              }}
            />
          )}

          {draft ? null : (
            <AttachmentsSection
              task={task}
              controller={attachments}
              canAdd={rights.edit}
              adding={attachAdding}
              onAddingChange={setAttachAdding}
            />
          )}

          {draft ? null : (
            <ActivitySection
              task={task}
              project={project}
              tab={tab}
              onTab={setTabChoice}
              comments={comments.data}
              commentsLoading={comments.loading}
              rights={rights}
              directory={directory}
              viewerId={pid}
              onHistoryAction={onHistoryAction}
              taskLabel={taskLabel}
              composer={
                <Composer
                  inline
                  task={task}
                  project={project}
                  rights={rights}
                  directory={directory}
                  viewerId={pid}
                  mentionInput={{
                    viewerId: pid,
                    taskOnly,
                    assigneeIds: task.assigneeIds,
                    creatorId: task.creatorId,
                    commenterIds,
                    memberIds,
                    contacts: mentionContacts,
                  }}
                  onAddToProject={(ids) =>
                    project &&
                    addMembers(
                      project.id,
                      ids.map((id) => ({
                        personId: id,
                        personState: directory.person(id).dormant ? 'dormant' : 'active',
                      })),
                      'member',
                    )
                  }
                  onSent={() => scroll.current?.scrollToEnd({ animated: true })}
                />
              }
            />
          )}
          {/* F-4d viii: nothing below Comments / History (History has who created it). */}
        </KeyboardAwareScrollView>

        <StatusMenu
          ref={statusMenu}
          project={project}
          currentColumnId={task.columnId}
          onSelect={(columnId) =>
            draft
              ? draft.set({ columnId })
              : project &&
                completion.moveTo(project, task, columnId, {
                  onlyOwnCompletion: onlyOwn,
                  resolveBlocker,
                })
          }
        />
        <PriorityMenu
          ref={priorityMenu}
          value={task.priority ?? null}
          onSelect={(p) => (draft ? draft.set({ priority: p }) : actions.setPriority(task, p))}
        />
        <DateSheet
          ref={dateSheet}
          onApply={(kind, valueMs, hasTime) =>
            draft
              ? kind === 'due' && draft.set({ dueMs: valueMs, dueHasTime: hasTime })
              : actions.setDate(task, kind, valueMs, hasTime, kind === 'due' ? due : start)
          }
          onRepeat={repeatEditable && !draft ? (next) => actions.setRepeat(task, next) : undefined}
        />
        {!linked ? (
          <TimeSpentSheet
            ref={timeSheet}
            entries={timeOpened && !timeLogs.loading ? timeLogs.data : null}
            task={task}
            viewerId={pid}
            canLog={mayLogTime}
            person={(id) => directory.person(id)}
            errorIds={timeErrorIds}
            onLog={(input) => logTime({ projectId: task.projectId, taskId: task.id }, input)}
            onEdit={(logId, changes) =>
              editTimeLogEntry({ projectId: task.projectId, taskId: task.id }, logId, changes)
            }
            onDelete={(logId) =>
              deleteTimeLogEntry({ projectId: task.projectId, taskId: task.id }, logId)
            }
            onRetry={(logId) => {
              const { dismiss } = useWriteErrors.getState();
              taskWriteErrors
                .filter((e) => timeLogIdOfLabel(e.label) === logId)
                .forEach((e) => dismiss(e.id));
              const entry = timeLogs.data.find((l) => l.id === logId);
              if (entry)
                editTimeLogEntry({ projectId: task.projectId, taskId: task.id }, logId, {
                  minutes: entry.minutes,
                  workDate: entry.workDate,
                  note: entry.note,
                });
            }}
          />
        ) : null}
        {project ? (
          <TagSheet
            ref={tagSheet}
            tags={project.tags}
            canCreate={rights.access === 'full'}
            onCreate={(name, color) => createTag(project, { name, color })}
            onApply={(ids) =>
              draft ? draft.set({ tagIds: [...ids] }) : actions.setTags(task, project, ids)
            }
          />
        ) : null}
        <OptionMenu
          ref={moreMenu}
          title={T.detail.more}
          sections={[
            { options: menuOptions.filter((o) => o.key === 'pin' || o.key === 'copy') },
            ...(m3.options.length > 0 ? [{ title: undefined, options: m3.options }] : []),
            { options: menuOptions.filter((o) => o.key !== 'pin' && o.key !== 'copy') },
          ].filter((sec) => sec.options.length > 0)}
          testID={TestIds.task.menu}
          onSelect={(key) => {
            if (!m3.onSelect(key)) onMenu(key);
          }}
        />
        <OptionMenu
          ref={addMenu}
          title={T.detail.addDetails}
          sections={[{ options: detailsOptions }]}
          testID={TestIds.task.addDetailsMenu}
          onSelect={(key) => {
            if (key === 'tags') tagSheet.current?.present(task.tagIds ?? []);
            else if (key === 'start') openDate('start');
            else if (key === 'time') openTime();
            else if (key === 'repeat') openDate('due', 'repeat');
            else if (key === 'relation') relationSheet.current?.present();
            else if (key === 'attachment') setAttachAdding(true);
            else if (key === 'subtask' || key === 'checklist')
              setAddRequest((r) => ({ ...r, [key]: r[key] + 1 }));
          }}
        />
        {draft ? (
          <ActionSheet
            open={draft.projectMenuOpen}
            onClose={() => draft.setProjectMenuOpen(false)}
            title={T.newTask.projectPickerTitle}
            message={draft.projectsNote ?? undefined}
            actions={draft.projects.map((p) => ({
              key: p.id,
              label: p.name,
              checked: p.id === task.projectId,
              onPress: () => draft.setProject(p.id),
              testID: TestIds.newTask.projectOption(p.id),
            }))}
            testID={TestIds.newTask.projectMenu}
          />
        ) : null}
        {rights.manageAssignees ? (
          <PeoplePicker ref={picker} onDone={(result) => onPicked(result)} />
        ) : null}
        {rights.editRelations ? (
          <AddRelationSheet
            ref={relationSheet}
            task={task}
            relations={relations}
            onPick={(type, other) => {
              const id = addRelation(task, type, other, existingRelation(relations, other));
              setHighlight({ relationId: id, at: Date.now() });
            }}
          />
        ) : null}
        {completion.element}
        <ShareSheet
          ref={shareSheet}
          projectId={task.projectId}
          taskId={task.id}
          info={shareInfo}
          recipients={shareRecipients}
          assigneeNames={task.assigneeIds.map((id) => ({
            personId: id,
            name: directory.person(id).name,
          }))}
          deepLink={taskDeepLink(task.projectId, task.id)}
          resolveBlockedBy={shareBlockedBy}
          statusId={task.columnId}
        />

        <ConfirmDialog
          open={confirmUnassign}
          onClose={() => setConfirmUnassign(false)}
          title={CS.unassign.title}
          description={unassignBody}
          confirmLabel={CS.unassign.confirm}
          cancelLabel={CS.unassign.cancel}
          confirmTestID={TestIds.taskCollab.unassignConfirm}
          cancelTestID={TestIds.taskCollab.unassignCancel}
          onConfirm={() => {
            actions.unassignMe(task);
            if (taskOnly) router.back();
          }}
        />

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{T.detail.deleteTitle}</AlertDialogTitle>
              <AlertDialogDescription>
                {[
                  T.detail.deleteBody,
                  subtasks.length > 0
                    ? plural(subtasks.length, {
                        one: T.detail.deleteSubtasksOne,
                        other: T.detail.deleteSubtasks,
                      })
                    : null,
                  recurrence ? M3.repeat.wontRepeat : null,
                  m3.deleteNote,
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
        {attachments.elements}
        {m3.elements}
        {confirmElement}
      </View>
    </TaskAttachmentsContext.Provider>
  );
}

/**
 * Completed repeating task (12A.14 step 4): "Next one: HOME-13 · Mon 8 Dec" (opens it), or
 * "Next one is created when you're online." until the completion has synced.
 */
function NextOccurrenceLine({
  projectId,
  nextTaskId,
  waiting,
  projectKey,
  nowMs,
  onOpen,
}: {
  projectId: string;
  nextTaskId: string | null;
  waiting: boolean;
  projectKey: string | null;
  nowMs: number;
  onOpen(taskId: string): void;
}) {
  const next = useTask(projectId, nextTaskId).data;
  if (!nextTaskId) {
    if (!waiting) return null;
    return (
      <View className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2">
        <Icon as={Repeat} size="md" scaleWithText className="text-muted-foreground" />
        <Text variant="subhead" className="flex-1 text-muted-foreground">
          {M3.repeat.nextOffline}
        </Text>
        <RowHairline />
      </View>
    );
  }
  const id = (next && taskShortId(next, projectKey ? { key: projectKey } : null)) ?? '…';
  const nextDue = next ? dueMs(next) : null;
  const date = nextDue == null ? '' : formatDate(nextDue, nowMs, next?.dueHasTime === true);
  return (
    <Pressable
      testID={TestIds.repeat.nextOccurrence}
      onPress={() => onOpen(nextTaskId)}
      className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2 active:bg-accent"
      accessibilityRole="link"
      accessibilityLabel={fmt(M3.repeat.nextOneLabel, { id, date })}
    >
      <Icon as={Repeat} size="md" scaleWithText className="text-primary" />
      <Text variant="subhead" className="flex-1 text-primary">
        {fmt(M3.repeat.nextOne, { id, date }).replace(/ · $/, '')}
      </Text>
      <RowHairline />
    </Pressable>
  );
}

/** Long enough for the screen reader to start on the focused title first. */
const ANNOUNCE_AFTER_FOCUS_MS = 1500;

/**
 * New task in an archived project (KD-2). At large text the button goes under the text. Announced
 * after the title, which takes the focus when the screen opens: a live region stays silent about
 * what is already there.
 */
function DraftArchivedNotice({ text, unarchive }: NonNullable<TaskDraftController['archived']>) {
  const stacked = useWindowDimensions().fontScale >= STACK_AT;
  React.useEffect(() => {
    const timer = setTimeout(
      () => AccessibilityInfo.announceForAccessibility(text),
      ANNOUNCE_AFTER_FOCUS_MS,
    );
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <View
      testID={TestIds.newTask.archivedNotice}
      className={cn(
        'mt-2 gap-2 rounded-group bg-muted p-3',
        stacked ? 'items-start' : 'flex-row flex-wrap items-center',
      )}
    >
      <View
        className={cn(
          'flex-row items-center gap-2',
          stacked ? 'self-stretch' : 'shrink grow basis-52',
        )}
      >
        <Icon as={Archive} size={18} className="text-muted-foreground" />
        <Text className="flex-1">{text}</Text>
      </View>
      {unarchive ? (
        <Button variant="outline" testID={TestIds.newTask.unarchive} onPress={unarchive}>
          <Text>{BS.unarchive}</Text>
        </Button>
      ) : null}
    </View>
  );
}
