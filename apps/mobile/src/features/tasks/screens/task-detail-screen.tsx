import { Stack } from 'expo-router';
import {
  Archive,
  Calendar,
  CalendarClock,
  CalendarX,
  Camera,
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
  BadgeCheck,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';

import {
  canAddSubtask,
  canLogTime,
  canSetFieldValues,
  isBlocked,
  liveFieldDefs,
  projectPermissions,
  showsPresence,
  waitingApprover,
} from '@karyavali/shared';

import { Callout } from '@/components/callout';
import { EmptyState } from '@/components/empty-state';
import { HeaderIconButton } from '@/components/navigation/header-buttons';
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
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { Skeleton } from '@/components/ui/skeleton';
import { Text, withRoom } from '@/components/ui/text';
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
  useSubtasksSharedWithMe,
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
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useRouter } from '@/hooks/use-router';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { APS } from '../approval-strings';
import { AS } from '../attachment-strings';
import { CS } from '../collab-strings';
import { ActivitySection, type ActivityTab } from '../components/activity-section';
import { AddRelationSheet, type AddRelationHandle } from '../components/add-relation-sheet';
import { AssigneesSection } from '../components/assignees-section';
import { TaskAttachmentsContext } from '../components/attachments/attachments-context';
import { AttachmentsSection } from '../components/attachments/attachments-section';
import { CoverHero } from '../components/attachments/cover-hero';
import { FileTarget } from '../components/attachments/file-target';
import { useAttachmentPicker } from '../components/attachments/use-attachment-picker';
import { useAttachmentsController } from '../components/attachments/use-attachments-controller';
import { ChecklistSection } from '../components/checklist-section';
import { BlockedBadge } from '../components/collab-bits';
import { Composer } from '../components/comments/composer';
import {
  DetailScrollWithComposer,
  type DetailScrollRef,
} from '../components/comments/composer-dock';
import { useTaskCompletion } from '../components/completion-gate';
import { DateSheet, type DateSheetHandle } from '../components/date-sheet';
import { DescriptionEditor, type DescriptionEditorHandle } from '../components/description-editor';
import { PRIORITY_META, priorityLabel, STATUS_META } from '../components/meta';
import { OptionMenu, type MenuHandle } from '../components/option-menu';
import { PresencePill } from '../components/presence-pill';
import { PriorityMenu } from '../components/priority-menu';
import { DETAIL_GROUP, PropertyRow, RowHairline } from '../components/property-row';
import { RelationsSection } from '../components/relations-section';
import { RepeatSheet, type RepeatSheetHandle } from '../components/repeat-sheet';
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
import { waitingWords } from '../domain/approver';
import { type BlockerInfo } from '../domain/collab-text';
import { everyoneMode, ringArcs } from '../domain/completion-flow';
import { dueState, formatDate, formatDateSpoken } from '../domain/dates';
import { defaultActivityTab } from '../domain/mention-people';
import { existingRelation, type RelationGroupKey } from '../domain/relation-view';
import { nextAppears, repeatOf, repeatSummary } from '../domain/repeat';
import { dueTextOf, shareInfoOf, shareRecipientsOf } from '../domain/share-info';
import { columnOf, dueMs, startMs, taskShortId } from '../domain/task-view';
import { formatDuration, spokenDuration } from '../domain/time-spent';
import { taskDeepLink } from '../domain/whatsapp-message';
import { useNow } from '../hooks/use-now';
import { useNudge } from '../hooks/use-nudge';
import { useOutsideTapReporter } from '../hooks/use-outside-tap';
import { usePeopleDirectory } from '../hooks/use-people-directory';
import { useReceivedFiles } from '../hooks/use-received-files';
import { useShareSubtasks } from '../hooks/use-share-subtasks';
import { useTaskApprover } from '../hooks/use-task-approver';
import { useTaskPhoto } from '../hooks/use-task-photo';
import { m3Strings as M3 } from '../m3-strings';
import { taskHref } from '../navigation';
import { PHS } from '../photo-strings';
import { shareStrings as SS } from '../share-strings';
import { draftKey, useDraft } from '../stores/comment-drafts';
import { useRecentTasks } from '../stores/recent-tasks';
import { taskStrings as T } from '../strings';

import type { TaskDraftFields } from '../domain/task-draft';

/**
 * T3 Task detail (push, tab bar hidden). Everything autosaves (§14.5): each change is one write
 * and one History entry. Offline edits are instant; the short ID shows "Pending" until synced.
 *
 * M2a: rights come from live listeners (role, assignees; E41): Owner, Members and the people
 * assigned to it or above it edit (KD-77), unassigned Viewers read (12.1). Assignees and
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
  if (task.deletedAt) return <DeletedTask task={task} role={access.role} />;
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

function DeletedTask({ task, role }: { task: TaskDoc; role: TaskRights['role'] }) {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const draft = useDraft(draftKey(task.projectId, task.id));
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
          projectPermissions(role).restoreTasks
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
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const rights = taskRights({ role, task, pid });
  const taskOnly = rights.taskOnlyView;

  const allSubtasks = useSubtasks(task.projectId, taskOnly ? null : task.id).data;
  const sharedSubtasks = useSubtasksSharedWithMe(task.projectId, task.id, taskOnly).data;
  const subtasks = (taskOnly ? sharedSubtasks : allSubtasks).filter((t) => !t.archived);
  const parent = useTask(
    task.projectId,
    taskOnly && !rights.inherited ? null : (task.parentId ?? null),
  ).data;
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
  const repeatSheet = React.useRef<RepeatSheetHandle>(null);
  const tagSheet = React.useRef<TagSheetHandle>(null);
  const editor = React.useRef<DescriptionEditorHandle>(null);
  const picker = React.useRef<PeoplePickerHandle>(null);
  const relationSheet = React.useRef<AddRelationHandle>(null);
  const shareSheet = React.useRef<ShareSheetHandle>(null);
  const timeSheet = React.useRef<TimeSpentSheetHandle>(null);
  const scroll = React.useRef<DetailScrollRef>(null);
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
  // Pasted and dropped files become attachments too (KD-8, KD-87): Owners and Members, as the grid.
  const attachmentPicker = useAttachmentPicker();
  const received = useReceivedFiles(task, attachmentPicker);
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
    canShowElsewhere: !rights.inheritedOnly,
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
  const dueText = dueTextOf(task, nowMs);
  const dueSpoken =
    due == null ? T.detail.rows.add : formatDateSpoken(due, nowMs, task.dueHasTime === true);
  const tags = (task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);

  // ---- M3 (mobile-m3-task): time spent, repeat, presence (12A.13, 12A.14, 12A.16) ----
  const linked = task.kind === 'mirror';
  const recurrence = linked ? null : (task.recurrence ?? null);
  const repeat = repeatOf(task);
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
      !rights.inheritedOnly &&
      showsPresence({
        projectMemberCount: project?.memberIds.length ?? 1,
        assigneeIds: task.assigneeIds,
        me: pid,
      }),
  });
  const repeatEditable = rights.full && !linked;
  // KD-86: its own row. A new task's draft has none, a done task only while its next one is to come.
  const showRepeatRow = !draft && (!!repeat || (repeatEditable && !done));
  const repeatText = repeat ? repeatSummary(repeat) : M3.repeat.never;
  // A repeating task has no due date. One from before that is shown until it is taken off, not changed.
  const showDueRow = !repeat || due != null;

  const goTask = (target: Pick<TaskDoc, 'projectId' | 'id'>) =>
    router.push(taskHref(target.projectId, target.id) as never);
  const resolveBlocker = (id: string) => blockers.current.get(id) ?? null;
  const toggleDone = () =>
    project && completion.toggle(project, task, { onlyOwnCompletion: onlyOwn, resolveBlocker });
  const canEditNow = rights.full && !task.archived && !m3.moving;
  const photo = useTaskPhoto({
    task,
    project,
    viewerId: pid,
    canEdit: canEditNow,
    draft: !!draft,
    attachments,
    onNewPhoto: () => project && completion.newPhoto(project, task),
  });
  const approval = useTaskApprover({
    task,
    project,
    viewerId: pid,
    canEdit: canEditNow,
    canFinish: rights.changeStatus && !task.archived && !m3.moving,
    draft: !!draft,
    onApprove: toggleDone,
    photos: photo.strip,
  });
  // KD-39: "Nudge" for anyone who can change an open task's Status (members or not) with other
  // assignees left to finish it.
  const nudge = useNudge({
    task: { ...task, waitingFor: waitingApprover(task, project) },
    projectArchived: project?.archived === true,
    viewerId: pid,
    role,
    draft: !!draft,
    person: (id) => directory.person(id),
    nowMs,
    onWhatsApp: (ids) => shareSheet.current?.present({ only: ids }),
  });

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
    ...(task.archived || !rights.remove
      ? []
      : [
          {
            key: 'archive',
            label: T.detail.menu.archive,
            icon: Archive,
            testID: TestIds.task.menuArchive,
          },
        ]),
    ...(rights.remove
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
    ...(!hasTags && project && (rights.full || Object.keys(project.tags).length > 0)
      ? [
          {
            key: 'tags',
            label: T.detail.rows.tags,
            icon: TagIcon,
            testID: TestIds.task.addDetailsTags,
          },
        ]
      : []),
    ...(approval.canAdd
      ? [
          {
            key: 'approver',
            label: APS.row,
            icon: BadgeCheck,
            testID: TestIds.approval.addDetails,
          },
        ]
      : []),
    ...(photo.canAdd
      ? [{ key: 'photo', label: PHS.row, icon: Camera, testID: TestIds.photo.addDetails }]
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
    ...(rights.full && attachments.attachments.length === 0 && !attachAdding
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
  ];
  // A new task's draft holds only Tags of these; the rest are offered once it is written.
  const detailsOptions = (
    readOnly ? addOptions.filter((o) => o.key === 'time') : addOptions
  ).filter((o) => !draft || o.key === 'tags');

  const openDate = (kind: 'due' | 'start') =>
    dateSheet.current?.present({
      kind,
      valueMs: kind === 'due' ? due : start,
      hasTime: kind === 'due' ? task.dueHasTime === true : task.startHasTime === true,
      otherMs: kind === 'start' ? due : start,
      keepDate: !!recurrence && !rights.full,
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
      cardMemberIds: role === null ? project.memberIds : undefined,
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
    // As after "Unassign me": the task is no longer theirs to see.
    if (taskOnly && !rights.inherited && result.removed.some((p) => p.personId === pid))
      router.back();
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
  const shareRecipients = shareRecipientsOf(
    task.assigneeIds.filter((id) => id !== pid),
    directory.person,
  );
  const shareInfo = shareInfoOf(task, project, nowMs);
  const shareSubtasks = useShareSubtasks(task, taskOnly);
  // Read when the sheet opens (blocker titles are collected by the Relations section).
  const shareBlockedBy = () =>
    (task.openBlockerIds ?? [])
      .map((id) => blockers.current.get(id)?.title)
      .filter((t): t is string => !!t);

  const unassignBody = rights.inherited
    ? CS.unassign.inherited
    : taskOnly
      ? CS.unassign.taskOnly
      : CS.unassign.member;
  // F-4d ix(b), xii: taps outside the notes / checklist field end editing.
  const outsideTap = useOutsideTapReporter();
  useDocumentTitle(task.title || T.newTask.newTask);
  const statusCategory = column?.category ?? 'open';
  const statusMeta = STATUS_META[statusCategory];
  const statusName = column?.name ?? statusMeta.label;
  // KD-2 (owner, 2026-12-18): the Personal project is named, like everywhere else.
  const projectName = project?.name ?? '';

  // KD-38: pinned under the task (DetailScrollWithComposer) while Comments is selected.
  const composer = (
    <Composer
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
      onSent={(_id, reply) => {
        // A reply lands in its thread, in view; a new comment at the end (KD-38).
        if (!reply) scroll.current?.scrollToEnd({ animated: true });
      }}
    />
  );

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
                    <HeaderIconButton
                      testID={TestIds.newTask.addAnother}
                      icon={Plus}
                      label={T.newTask.addAnother}
                      onPress={onAddAnother}
                    />
                  ) : null}
                  <HeaderIconButton
                    testID={TestIds.taskShare}
                    icon={Share2}
                    label={SS.button}
                    onPress={() => shareSheet.current?.present()}
                  />
                  <HeaderIconButton
                    testID={TestIds.task.more}
                    icon={Ellipsis}
                    label={T.detail.more}
                    onPress={() => moreMenu.current?.present()}
                  />
                </View>
              ),
          }}
        />
        {/*
          Keeps the focused field above the keyboard (Add details → Checklist / Subtask inputs,
          the notes box); the comment composer is pinned under it while Comments is selected
          (KD-38).
        */}
        <DetailScrollWithComposer
          scrollRef={scroll}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8 }}
          composer={draft || tab !== 'comments' ? null : composer}
          overlay={
            <FileTarget
              testID={TestIds.attachments.drop}
              label={AS.drop.task}
              enabled={!draft && !readOnly && rights.full}
              page
              onFiles={(files) => void received.onPage(files)}
            />
          }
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
            Breadcrumb: project · short ID (or Pending). Everyone who sees a task can open its
            project (KD-79); plain text only where that has nothing to show. A new
            task's draft has neither yet (F-4d ii): it appears once the task is written.
          */}
          {draft ? null : (
            <View className="flex-row flex-wrap items-center gap-x-2">
              {taskOnly && (project?.archived || task.archived) ? (
                <View className="min-h-12 justify-center">
                  <Text variant="subhead" className="text-muted-foreground">
                    {withRoom(project?.name ?? '')}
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
                    {withRoom(project?.name ?? '')}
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
                    {withRoom(shortId)}
                  </Text>
                </Pressable>
              ) : (
                <PendingChip testID={TestIds.task.pendingChip} />
              )}
            </View>
          )}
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
            <Callout
              testID={TestIds.task.syncError}
              className="mt-2"
              tone="destructive"
              icon={CircleAlert}
              accessibilityRole="alert"
              actions={[
                {
                  label: T.detail.copyChanges,
                  testID: TestIds.task.syncErrorCopy,
                  onPress: copyChanges,
                },
                {
                  label: T.detail.dismiss,
                  testID: TestIds.task.syncErrorDismiss,
                  onPress: dismissErrors,
                },
              ]}
            >
              {T.detail.syncFailed}
            </Callout>
          ) : null}

          {task.archived ? (
            <Callout
              testID={TestIds.task.archivedBanner}
              className="mt-2"
              icon={Archive}
              actions={
                rights.remove
                  ? [
                      {
                        label: T.detail.unarchive,
                        testID: TestIds.task.unarchive,
                        onPress: () => actions.setArchived(task, false),
                      },
                    ]
                  : undefined
              }
            >
              {T.detail.archived}
            </Callout>
          ) : null}

          {draft?.archived ? <DraftArchivedNotice {...draft.archived} /> : null}

          {/*
            Not-on-Karyavali invite banner (mobile-people, 12.4.3). A banner, so it sits at the top
            with the others (KD-28, owner 2026-12-19). A new task's draft has no invite yet.
          */}
          {draft ? null : (
            <InviteBanner
              className="mt-2"
              taskId={task.id}
              taskTitle={task.title}
              assigneeIds={task.assigneeIds}
              onSendWhatsApp={(ids) => shareSheet.current?.present({ only: ids })}
            />
          )}

          {approval.notice}
          {photo.notice}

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
                waiting={draft ? null : waitingWords(task, project)}
                onPress={toggleDone}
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
              hasApprover={approval.hasApprover}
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
            {approval.row}
            {photo.row}
            {showDueRow ? (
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
                readOnly={readOnly || !!repeat}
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
            ) : null}
            {showRepeatRow ? (
              <PropertyRow
                testID={TestIds.repeat.taskRow}
                icon={Repeat}
                label={M3.repeat.row}
                readOnly={!repeatEditable}
                onPress={() =>
                  repeatSheet.current?.present({
                    taskId: task.id,
                    current: repeat,
                    dueMs: due,
                    dueHasTime: task.dueHasTime === true,
                  })
                }
                accessibilityLabel={`${M3.repeat.row}, ${repeatText}`}
              >
                <Text className={repeat ? 'shrink text-right' : 'text-muted-foreground'}>
                  {repeatText}
                </Text>
              </PropertyRow>
            ) : null}
            {recurrence && done && !recurrence.lastOne ? (
              <NextOccurrenceLine
                projectId={task.projectId}
                nextTaskId={recurrence.nextTaskId}
                appears={
                  nextAppears(task, nowMs) ??
                  (task.pending || task.fromCache ? M3.repeat.nextOffline : null)
                }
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
            Add details sits right under the properties (KD-28): what it adds as rows (Tags, Start
            date, Time spent) shows just above it, and the sections it adds open just below it.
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

          {project && !draft ? (
            <SubtasksSection
              subtasks={subtasks}
              project={project}
              canAdd={depthOk}
              readOnly={readOnly}
              canToggle={(sub) =>
                !readOnly || (!task.archived && taskRights({ role, task: sub, pid }).changeStatus)
              }
              addRequest={addRequest.subtask}
              onOpen={goTask}
              onToggle={(sub) =>
                completion.toggle(project, sub, {
                  onlyOwnCompletion: taskRights({ role, task: sub, pid }).onlyOwnCompletion,
                })
              }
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
              directory={directory}
              viewerId={pid}
              picker={attachmentPicker}
              canAdd={rights.full}
              adding={attachAdding}
              onAddingChange={setAttachAdding}
            />
          )}

          {/*
            Notes (T9) are the last content block, right above Comments / History (KD-28, owner
            2026-12-19): what Add details adds (Subtasks, Checklist, Relations, Attachments) opens
            between Add details and the notes.
          */}
          <View className="mt-4">
            <DescriptionEditor
              ref={editor}
              value={task.description ?? ''}
              readOnly={readOnly}
              onPasteFiles={draft || readOnly || !rights.full ? undefined : received.inNotes}
              onSave={(text) =>
                draft ? draft.set({ description: text }) : actions.setDescription(task, text)
              }
            />
          </View>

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
            />
          )}
          {/* F-4d viii: nothing below Comments / History (History has who created it). */}
        </DetailScrollWithComposer>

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
        />
        {repeatEditable && !draft ? (
          <RepeatSheet ref={repeatSheet} onRepeat={(next) => actions.setRepeat(task, next)} />
        ) : null}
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
            canCreate={rights.full}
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
            {
              options: [
                ...nudge.options,
                ...menuOptions.filter((o) => o.key !== 'pin' && o.key !== 'copy'),
              ],
            },
          ].filter((sec) => sec.options.length > 0)}
          testID={TestIds.task.menu}
          onSelect={(key) => {
            if (!m3.onSelect(key) && !nudge.onSelect(key)) onMenu(key);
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
            else if (key === 'approver') runAfterSheetsClose(approval.openMenu);
            else if (key === 'photo') photo.turnOn();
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
        {approval.elements}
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
          subtasks={shareSubtasks}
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
            if (taskOnly && !rights.inherited) router.back();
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
                  repeat ? M3.repeat.wontRepeat : null,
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
        {nudge.element}
      </View>
    </TaskAttachmentsContext.Provider>
  );
}

/**
 * Completed repeating task (12A.14 step 4): "Next one appears tomorrow", and once it is there
 * "Next one: HOME-13" (opens it), with its due date if it has one (from before KD-86).
 */
function NextOccurrenceLine({
  projectId,
  nextTaskId,
  appears,
  projectKey,
  nowMs,
  onOpen,
}: {
  projectId: string;
  nextTaskId: string | null;
  /** What is known about its day. */
  appears: string | null;
  projectKey: string | null;
  nowMs: number;
  onOpen(taskId: string): void;
}) {
  const next = useTask(projectId, nextTaskId).data;
  if (!nextTaskId) {
    if (!appears) return null;
    return (
      <View
        testID={TestIds.repeat.nextWaiting}
        className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2"
      >
        <Icon as={Repeat} size="md" scaleWithText className="text-muted-foreground" />
        <Text variant="subhead" className="flex-1 text-muted-foreground">
          {appears}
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
      accessibilityLabel={fmt(M3.repeat.nextOneLabel, { id, date }).replace(/, $/, '')}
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
 * New task in an archived project (KD-2): a `Callout` (KD-10.10) whose Unarchive action goes under
 * the text and wraps at large text. Announced after the title, which takes the focus when the
 * screen opens: a live region stays silent about what is already there.
 */
function DraftArchivedNotice({ text, unarchive }: NonNullable<TaskDraftController['archived']>) {
  React.useEffect(() => {
    const timer = setTimeout(
      () => AccessibilityInfo.announceForAccessibility(text),
      ANNOUNCE_AFTER_FOCUS_MS,
    );
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <Callout
      testID={TestIds.newTask.archivedNotice}
      className="mt-2"
      icon={Archive}
      actions={
        unarchive
          ? [{ label: BS.unarchive, testID: TestIds.newTask.unarchive, onPress: unarchive }]
          : undefined
      }
    >
      {text}
    </Callout>
  );
}
