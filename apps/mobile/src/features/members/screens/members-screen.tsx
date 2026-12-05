import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  CircleAlert,
  Clock,
  Crown,
  Eye,
  FolderX,
  ListFilter,
  LogOut,
  Send,
  UserMinus,
  UserPen,
  UserPlus,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { ruleReferences } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { PersonAvatar } from '@/components/person-avatar';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  addMembers,
  archiveProject,
  DEFAULT_FILTERS,
  leaveProject,
  opsByPerson,
  removeMember,
  retryMemberOp,
  runMemberCall,
  setMemberRole,
  useBoardTasks,
  useMemberOps,
  useMembers,
  useProject,
  useProjectCard,
  useProjectHistory,
  useProjectRole,
  useWriteErrors,
} from '@/data';
import { projectHref, PROJECTS_HREF } from '@/features/board/navigation';
import { useBoardPrefs } from '@/features/board/stores/board-prefs';
import { BS } from '@/features/board/strings';
import { useRules } from '@/features/rules/data/rules';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import {
  PeoplePicker,
  type PeoplePickerHandle,
  type PeoplePickerResult,
} from '../components/people-picker';
import { ProjectHistoryList } from '../components/project-history-list';
import { resolvePeople, shareInvite } from '../data/invites';
import {
  assignmentCounts,
  buildMemberRows,
  buildTaskOnlyRows,
  leaveOutcome,
  memberRowMenu,
  taskOnlyRowMenu,
  transferCandidates,
  type MemberRow,
  type RowMenuItem,
  type TaskOnlyRow,
} from '../domain/members';
import { projectHistorySentences } from '../domain/project-history';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { membersHref } from '../navigation';
import { MS } from '../strings';

const M = MS.members;
const ROLE_LABEL = { owner: M.owner, member: M.member, viewer: M.viewer } as const;

type MenuTarget = { kind: 'member'; row: MemberRow } | { kind: 'task-only'; row: TaskOnlyRow };

/**
 * J12 Members (ux-spec 12.10): who is in this project and their roles, people with task-only
 * access, transfer ownership, leave, and the last member changes. Not on the Personal project.
 */
export function MembersScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.5;

  const projectState = useProject(projectId);
  const project = projectState.data;
  const { role, loading: roleLoading } = useProjectRole(project);
  const members = useMembers(project && !project.personal ? projectId : null);
  const card = useProjectCard(project && !project.personal ? projectId : null);
  const tasks = useBoardTasks(project && !project.personal ? projectId : null);
  const history = useProjectHistory(project && !project.personal ? projectId : null, 5);
  const ops = useMemberOps((s) => s.ops);
  const writeErrors = useWriteErrors((s) => s.errors);
  const picker = React.useRef<PeoplePickerHandle>(null);

  const [menu, setMenu] = React.useState<MenuTarget | null>(null);
  const [removeFor, setRemoveFor] = React.useState<MemberRow | null>(null);
  const [leaveOpen, setLeaveOpen] = React.useState(false);

  const counts = React.useMemo(() => assignmentCounts(tasks.data), [tasks.data]);
  const memberIds = React.useMemo(() => members.data.map((m) => m.personId), [members.data]);
  const taskOnlyIds = React.useMemo(
    () => [...(card.data?.taskAccessIds ?? []), ...counts.keys()],
    [card.data?.taskAccessIds, counts],
  );
  const historyActors = React.useMemo(
    () =>
      history.data.flatMap((e) =>
        [e.actorId, (e.meta as { personId?: string } | null)?.personId].filter(
          (id): id is string => typeof id === 'string',
        ),
      ),
    [history.data],
  );
  const directory = usePersonDirectory([...memberIds, ...taskOnlyIds, ...historyActors]);
  const nameOf = (id: string) => (id === pid ? M.you : directory.nameOf(id));

  const rows = buildMemberRows(members.data, pid, nameOf);
  const taskOnly = buildTaskOnlyRows(card.data?.taskAccessIds ?? [], memberIds, counts, nameOf);
  const rowOps = opsByPerson(ops, projectId);
  const sentences = projectHistorySentences(history.data, {
    viewerId: pid,
    nameOf: (id) => directory.nameOf(id),
  });
  const isOwner = role === 'owner';
  const others = transferCandidates(members.data, pid);
  // M4 (12B.18 J12): the Owner sees how many rules name the person (they pause on removal).
  const rules = useRules(isOwner && removeFor ? projectId : null).data;
  const ruleCount = removeFor
    ? rules.filter((r) => ruleReferences(r).personIds.includes(removeFor.personId)).length
    : 0;

  // Removed while open, or not a project with members: 9.6 unavailable.
  if (!projectState.loading && (!project || project.personal || (role === null && !roleLoading))) {
    return (
      <View testID={TestIds.members.screen} className="flex-1 bg-background">
        <Stack.Screen options={{ title: M.title }} />
        <EmptyState
          testID={TestIds.members.unavailable}
          icon={FolderX}
          title={BS.unavailable.title}
          body={BS.unavailable.body}
          action={{ label: BS.unavailable.action, onPress: () => router.dismissTo(PROJECTS_HREF) }}
        />
      </View>
    );
  }

  const onAddPeople = (result: PeoplePickerResult) => {
    if (result.mode !== 'add' || !project) return;
    const known = result.selected.filter((p) => p.personId && p.state);
    if (known.length > 0) {
      addMembers(
        project.id,
        known.map((p) => ({ personId: p.personId as string, personState: p.state as 'active' })),
        result.role,
      );
    }
    for (const p of result.selected.filter((x) => !x.personId || !x.state)) {
      runMemberCall(
        { key: `add:${project.id}/${p.key}`, projectId: project.id, personId: p.key },
        async () => {
          const [resolved] = await resolvePeople([p]);
          if (resolved) {
            addMembers(
              project.id,
              [{ personId: resolved.personId, personState: resolved.state }],
              result.role,
            );
          }
        },
      );
    }
  };

  const openPicker = () =>
    project &&
    picker.current?.present({
      mode: 'add',
      projectId: project.id,
      projectName: project.name,
      personal: false,
      isOwner,
    });

  const runMenu = (item: RowMenuItem, target: MenuTarget) => {
    if (!project) return;
    const personId = target.row.personId;
    switch (item) {
      case 'role-member':
      case 'role-viewer': {
        const next = item === 'role-member' ? 'member' : 'viewer';
        if (target.kind === 'member' && target.row.role !== next) {
          setMemberRole(project.id, personId, next);
        }
        break;
      }
      case 'remove':
        if (target.kind === 'member') setRemoveFor(target.row);
        break;
      case 'send-invite':
        void shareInvite({ kind: 'project', project: project.name });
        break;
      case 'add-member':
      case 'add-viewer':
        addMembers(
          project.id,
          [{ personId, personState: directory.get(personId).dormant ? 'dormant' : 'active' }],
          item === 'add-member' ? 'member' : 'viewer',
        );
        break;
      case 'show-tasks':
        // J3 List filtered to this person's tasks (People filter, mobile-task).
        useBoardPrefs.getState().setView(project.id, 'list');
        useBoardPrefs.getState().setFilters(project.id, {
          ...DEFAULT_FILTERS,
          ...useBoardPrefs.getState().byProject[project.id]?.filters,
          assigneeIds: [personId],
        });
        router.push(projectHref(project.id));
        break;
      case 'leave':
        setLeaveOpen(true);
        break;
    }
  };

  const menuItems: RowMenuItem[] = menu
    ? menu.kind === 'member'
      ? memberRowMenu(role, menu.row)
      : taskOnlyRowMenu(role)
    : [];
  const menuActions: SheetAction[] = menu
    ? menuItems.map((item) => menuAction(item, menu, () => runMenu(item, menu)))
    : [];

  const outcome = leaveOutcome(role, members.data, pid);
  const leaveNow = () => {
    if (!project) return;
    leaveProject(project.id);
    router.dismissTo(PROJECTS_HREF);
  };

  const rowError = (personId: string): { retry(): void } | null => {
    const op = rowOps.get(personId);
    if (op?.status === 'failed') return { retry: () => retryMemberOp(op.key) };
    const failed = writeErrors.find(
      (e) => e.projectId === projectId && e.label.startsWith(`Change role:${personId}:`),
    );
    if (!failed) return null;
    return {
      retry: () => {
        useWriteErrors.getState().dismiss(failed.id);
        const next = failed.label.endsWith(':viewer') ? 'viewer' : 'member';
        setMemberRole(projectId, personId, next);
      },
    };
  };

  const loading = projectState.loading || members.loading;

  return (
    <View testID={TestIds.members.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: M.title,
          headerRight: isOwner
            ? () => (
                <Pressable
                  testID={TestIds.members.add}
                  onPress={openPicker}
                  role="button"
                  accessibilityLabel={M.add}
                  className="size-12 items-center justify-center"
                >
                  <Icon as={UserPlus} size={22} className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView contentContainerClassName="gap-6 p-4 pb-12">
        <Section
          testID={TestIds.members.section('members')}
          title={fmt(M.section, { n: rows.length }).toUpperCase()}
        >
          {loading && rows.length === 0 ? (
            <View testID={TestIds.members.skeleton}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="min-h-14 flex-row items-center gap-3 bg-card px-4 py-2">
                  <Skeleton className="size-10 rounded-full" />
                  <Skeleton className="h-4 flex-1" />
                </View>
              ))}
            </View>
          ) : (
            rows.map((row, i) => {
              const info = directory.get(row.personId);
              const items = memberRowMenu(role, row);
              const op = rowOps.get(row.personId);
              const member = members.data.find((m) => m.personId === row.personId);
              const error = rowError(row.personId);
              return (
                <View key={row.personId} className={cn(i > 0 && 'border-t border-border')}>
                  <PersonLine
                    testID={TestIds.members.row(row.personId)}
                    roleTestID={TestIds.members.role(row.personId)}
                    name={row.name}
                    avatarName={info.name}
                    avatarUrl={info.avatarUrl}
                    dormant={row.pending}
                    subtitle={row.pending ? M.notOnKaryavali : null}
                    trailing={row.pending ? M.pending : ROLE_LABEL[row.role]}
                    stacked={stacked}
                    pendingTestID={
                      op?.status === 'pending' || member?.pending
                        ? TestIds.members.pending(row.personId)
                        : null
                    }
                    label={
                      row.pending
                        ? `${row.name}, ${M.notOnKaryavali.toLowerCase()}, ${M.pending}`
                        : `${row.name}, ${ROLE_LABEL[row.role]}`
                    }
                    onPress={items.length > 0 ? () => setMenu({ kind: 'member', row }) : undefined}
                  />
                  {error ? <ErrorRow personId={row.personId} onRetry={error.retry} /> : null}
                </View>
              );
            })
          )}
          {isOwner && !loading && rows.length <= 1 ? (
            <View
              testID={TestIds.members.onlyYouHint}
              className="flex-row flex-wrap items-center gap-2 border-t border-border bg-card px-4 py-3"
            >
              {/* The nav "Add people" stays the one control with that label (ux-spec 12.10): the
                  hint's button reads as the hint, and the hint text is not read twice. */}
              <Text
                variant="muted"
                className="flex-1"
                importantForAccessibility="no"
                accessibilityElementsHidden
              >
                {M.onlyYouHint}
              </Text>
              <Button variant="link" onPress={openPicker} accessibilityLabel={M.onlyYouHint}>
                <Text>{M.add}</Text>
              </Button>
            </View>
          ) : null}
        </Section>

        {taskOnly.length > 0 ? (
          <Section
            testID={TestIds.members.section('task-only')}
            title={fmt(M.taskOnlySection, { n: taskOnly.length }).toUpperCase()}
          >
            {taskOnly.map((row, i) => {
              const info = directory.get(row.personId);
              const tasksText =
                row.taskCount === 1 ? M.tasksOne : fmt(M.tasks, { n: row.taskCount });
              const error = rowError(row.personId);
              return (
                <View key={row.personId} className={cn(i > 0 && 'border-t border-border')}>
                  <PersonLine
                    testID={TestIds.members.row(row.personId)}
                    name={row.name}
                    avatarName={info.name}
                    avatarUrl={info.avatarUrl}
                    dormant={info.dormant}
                    subtitle={tasksText}
                    trailing={null}
                    stacked={stacked}
                    pendingTestID={
                      rowOps.get(row.personId)?.status === 'pending'
                        ? TestIds.members.pending(row.personId)
                        : null
                    }
                    label={`${row.name}, ${tasksText}`}
                    onPress={() => setMenu({ kind: 'task-only', row })}
                  />
                  {error ? <ErrorRow personId={row.personId} onRetry={error.retry} /> : null}
                </View>
              );
            })}
          </Section>
        ) : null}

        <Section>
          {isOwner && others.length > 0 ? (
            <ActionLine
              testID={TestIds.members.transfer}
              icon={Crown}
              label={M.transfer}
              onPress={() => router.push(membersHref(projectId, 'transfer'))}
            />
          ) : null}
          <ActionLine
            testID={TestIds.members.leave}
            icon={LogOut}
            label={M.leave}
            destructive
            className={isOwner && others.length > 0 ? 'border-t border-border' : undefined}
            onPress={() => setLeaveOpen(true)}
          />
        </Section>

        <Section testID={TestIds.members.section('history')} title={M.historySection.toUpperCase()}>
          <ProjectHistoryList sentences={sentences.slice(0, 5)} compact />
          <ActionLine
            testID={TestIds.members.historyShowAll}
            label={M.showAll}
            className="border-t border-border"
            onPress={() => router.push(membersHref(projectId, 'history'))}
          />
        </Section>

        <Text variant="footnote" className="px-4 text-muted-foreground">
          {M.footer}
        </Text>
      </ScrollView>

      <PeoplePicker ref={picker} onDone={onAddPeople} />
      <ActionSheet
        testID={TestIds.members.menu}
        open={menu !== null}
        onClose={() => setMenu(null)}
        title={menu?.row.name}
        actions={menuActions}
      />
      <RemoveDialog
        row={removeFor}
        projectName={project?.name ?? ''}
        taskCount={removeFor ? (counts.get(removeFor.personId) ?? 0) : 0}
        ruleCount={ruleCount}
        onClose={() => setRemoveFor(null)}
        onRemove={(unassign) => removeFor && removeMember(projectId, removeFor.personId, unassign)}
      />
      <ConfirmDialog
        open={leaveOpen && outcome === 'confirm'}
        onClose={() => setLeaveOpen(false)}
        title={fmt(MS.leave.title, { project: project?.name ?? '' })}
        description={MS.leave.body}
        confirmLabel={MS.leave.confirm}
        destructive
        confirmTestID={TestIds.members.leaveConfirm}
        onConfirm={leaveNow}
      />
      <ConfirmDialog
        open={leaveOpen && outcome === 'transfer-first'}
        onClose={() => setLeaveOpen(false)}
        title={MS.leave.ownerTitle}
        description={fmt(MS.leave.ownerBody, { project: project?.name ?? '' })}
        confirmLabel={MS.leave.ownerConfirm}
        confirmTestID={TestIds.members.leaveConfirm}
        onConfirm={() => router.push(membersHref(projectId, 'transfer'))}
      />
      <ConfirmDialog
        open={leaveOpen && outcome === 'alone'}
        onClose={() => setLeaveOpen(false)}
        title={MS.leave.aloneTitle}
        description={fmt(MS.leave.aloneBody, { project: project?.name ?? '' })}
        confirmLabel={MS.leave.aloneConfirm}
        confirmTestID={TestIds.members.leaveConfirm}
        onConfirm={() => {
          archiveProject(projectId);
          router.dismissTo(PROJECTS_HREF);
        }}
      />
    </View>
  );
}

function menuAction(item: RowMenuItem, target: MenuTarget, onPress: () => void): SheetAction {
  const role = target.kind === 'member' ? target.row.role : null;
  switch (item) {
    case 'role-member':
      return {
        key: item,
        label: M.member,
        icon: UserPen,
        checked: role === 'member',
        onPress,
        testID: TestIds.members.menuRole('member'),
      };
    case 'role-viewer':
      return {
        key: item,
        label: M.viewer,
        icon: Eye,
        checked: role === 'viewer',
        onPress,
        testID: TestIds.members.menuRole('viewer'),
      };
    case 'remove':
      return {
        key: item,
        label: M.remove,
        icon: UserMinus,
        destructive: true,
        onPress,
        testID: TestIds.members.menuRemove,
      };
    case 'send-invite':
      return {
        key: item,
        label: M.sendInvite,
        icon: Send,
        onPress,
        testID: TestIds.members.menuSendInvite,
      };
    case 'add-member':
      return {
        key: item,
        label: M.addAsMember,
        icon: UserPlus,
        onPress,
        testID: TestIds.members.menuAddMember,
      };
    case 'add-viewer':
      return {
        key: item,
        label: M.addAsViewer,
        icon: Eye,
        onPress,
        testID: TestIds.members.menuAddViewer,
      };
    case 'show-tasks':
      return {
        key: item,
        label: M.showTasks,
        icon: ListFilter,
        onPress,
        testID: TestIds.members.menuShowTasks,
      };
    case 'leave':
      return {
        key: item,
        label: M.leaveMenu,
        icon: LogOut,
        destructive: true,
        onPress,
        testID: TestIds.members.menuLeave,
      };
  }
}

function Section({
  title,
  testID,
  children,
}: {
  title?: string;
  testID?: string;
  children: React.ReactNode;
}) {
  return (
    <View testID={testID} className="gap-2">
      {title ? (
        <Text variant="section" role="heading" className="px-4">
          {title}
        </Text>
      ) : null}
      <View className="overflow-hidden rounded-xl bg-card">{children}</View>
    </View>
  );
}

type PersonLineProps = {
  testID: string;
  roleTestID?: string;
  pendingTestID: string | null;
  name: string;
  /** Real name for the initials: the viewer's row is labelled "You", its avatar is not "Y". */
  avatarName?: string;
  avatarUrl: string | null;
  dormant: boolean;
  subtitle: string | null;
  trailing: string | null;
  stacked: boolean;
  label: string;
  onPress?: () => void;
};

/** Member row: no chevron (rows open a menu, 12.10); role under the name at large text. */
function PersonLine(props: PersonLineProps) {
  const {
    testID,
    roleTestID,
    pendingTestID,
    name,
    avatarName,
    avatarUrl,
    dormant,
    subtitle,
    trailing,
    stacked,
    label,
    onPress,
  } = props;
  const role = trailing ? (
    <Text testID={roleTestID} variant="muted">
      {trailing}
    </Text>
  ) : null;
  const content = (
    <>
      <PersonAvatar name={avatarName ?? name} uri={avatarUrl} dormant={dormant} />
      <View className="flex-1 gap-0.5">
        <Text>{name}</Text>
        {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
        {stacked ? role : null}
      </View>
      {pendingTestID ? (
        <View testID={pendingTestID}>
          <Icon as={Clock} size={16} className="text-muted-foreground" />
        </View>
      ) : null}
      {stacked ? null : role}
    </>
  );
  const className = 'min-h-14 flex-row items-center gap-3 px-4 py-2';
  if (!onPress) {
    return (
      <View testID={testID} className={className} accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      accessibilityHint={M.rowHint}
      className={cn(className, 'active:bg-accent')}
    >
      {content}
    </Pressable>
  );
}

function ActionLine({
  testID,
  icon,
  label,
  destructive,
  className,
  onPress,
}: {
  testID: string;
  icon?: typeof Crown;
  label: string;
  destructive?: boolean;
  className?: string;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      className={cn('min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-accent', className)}
    >
      {icon ? (
        <Icon as={icon} size={20} className={destructive ? 'text-destructive' : 'text-primary'} />
      ) : null}
      <Text className={destructive ? 'text-destructive' : 'text-primary'}>{label}</Text>
    </Pressable>
  );
}

function ErrorRow({ personId, onRetry }: { personId: string; onRetry(): void }) {
  return (
    <View
      testID={TestIds.members.error(personId)}
      className="flex-row flex-wrap items-center gap-2 px-4 pb-2"
    >
      <Icon as={CircleAlert} size={16} className="text-destructive" />
      <Text variant="footnote" className="flex-1 text-destructive">
        {M.errorRow}
      </Text>
      <Button variant="link" testID={TestIds.members.retry(personId)} onPress={onRetry}>
        <Text>{M.tryAgain}</Text>
      </Button>
    </View>
  );
}

/** "Remove {name} from {project}?" with Remove · Remove and unassign · Cancel (12.10). */
function RemoveDialog({
  row,
  projectName,
  taskCount,
  ruleCount = 0,
  onClose,
  onRemove,
}: {
  row: MemberRow | null;
  projectName: string;
  taskCount: number;
  ruleCount?: number;
  onClose(): void;
  onRemove(unassign: boolean): void;
}) {
  const name = row?.name ?? '';
  const body =
    taskCount === 0
      ? fmt(MS.remove.bodyNone, { name })
      : taskCount === 1
        ? fmt(MS.remove.bodyAssignedOne, { name })
        : fmt(MS.remove.bodyAssigned, { name, n: taskCount });
  const rulesLine =
    ruleCount === 1
      ? fmt(MS.remove.ruleAssigns, { name })
      : ruleCount > 1
        ? fmt(MS.remove.rulesAssign, { name, n: ruleCount })
        : null;
  const choose = (unassign: boolean) => {
    onClose();
    onRemove(unassign);
  };
  return (
    <AlertDialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {fmt(MS.remove.title, { name, project: projectName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {rulesLine ? `${body} ${rulesLine}` : body}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel testID={TestIds.members.removeCancel} onPress={onClose}>
            <Text>{M.cancel}</Text>
          </AlertDialogCancel>
          {taskCount > 0 ? (
            <AlertDialogAction
              testID={TestIds.members.removeUnassign}
              className="bg-destructive"
              onPress={() => choose(true)}
            >
              <Text className="text-destructive-foreground">{MS.remove.removeUnassign}</Text>
            </AlertDialogAction>
          ) : null}
          <AlertDialogAction
            testID={TestIds.members.removeConfirm}
            className="bg-destructive"
            onPress={() => choose(false)}
          >
            <Text className="text-destructive-foreground">{MS.remove.remove}</Text>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
