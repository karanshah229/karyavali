import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarX,
  ChevronsUp,
  Ellipsis,
  FolderX,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  Shapes,
  UsersRound,
  SearchX,
  ListPlus,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, ScrollView, TextInput, View } from 'react-native';

import { firstColumnOf, SAVED_FILTER_LIMIT, type Column } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { Chip } from '@/components/ui/chip';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  archiveTasks,
  countActiveFilters,
  DEFAULT_FILTERS,
  groupByColumn,
  groupForList,
  isFiltered,
  matchesFilters,
  moveColumn,
  moveTask,
  orderAtEnd,
  orderAtIndex,
  pinProject,
  unarchiveProject,
  unpinProject,
  useAllProjects,
  useBoardTasks,
  usePinLookup,
  useProject,
  useProjectRole,
  useWriteErrors,
  type BoardFilters,
  type QuickChip,
  type TaskDoc,
} from '@/data';
import { useSavedFilters } from '@/data/saved-filters';
import { Facepile, membersHref } from '@/features/members';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { MS } from '@/features/members/strings';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import {
  DeleteStatusDialog,
  EditStatusSheet,
  type StatusEditorState,
} from '@/features/projects/components/status-editors';
import { openQuickAdd, QuickAddFab } from '@/features/quick-add';
import { blockerResolver, useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { BoardView, type CardAction } from '../components/board-view';
import { FilterSheet } from '../components/filter-sheet';
import { ListView, type ListSectionModel } from '../components/list-view';
import { useSavedFilterManager } from '../components/saved-filter-dialogs';
import { useTaskActions } from '../components/task-actions';
import { projectFootnote } from '../domain/card';
import { cardInfo, childrenByParent, type CardInfo } from '../domain/card';
import { projectViewState } from '../domain/project-view-state';
import {
  boardDiffersFromDefault,
  boardSummary,
  boardToQuery,
  queryToBoard,
  sameQuery,
} from '../domain/saved-filter-query';
import { projectSubHref, PROJECTS_HREF } from '../navigation';
import { useBoardPrefs, useProjectPrefs } from '../stores/board-prefs';
import { BS } from '../strings';

const QUICK_ICONS: Record<QuickChip, typeof CalendarClock> = {
  dueSoon: CalendarClock,
  overdue: CalendarX,
  high: ChevronsUp,
};

/**
 * J3 Project screen: Board view and List view of one project, quick filter chips, in-project
 * search, filter and sort sheet, project ⋯ menu, column menus, the floating "+" (quick add with
 * the status in view) and the card / row menus.
 */
export function ProjectScreen() {
  const { projectId: rawId } = useLocalSearchParams<{ projectId: string }>();
  const projectId = rawId ?? '';
  const router = useRouter();
  const { colors } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);

  const projectState = useProject(projectId);
  // The projects list (also live, also offline-first) usually has the project already, e.g. right
  // after J2 created it: use it for the header and body until the document listener answers.
  const allProjects = useAllProjects().data;
  const listed = allProjects.find((p) => p.id === projectId) ?? null;
  const viewState = projectViewState(projectState, listed);
  // Diagnostics (logcat ReactNativeJS, release builds too): J3 still has no project after 5 s.
  const allCount = allProjects.length;
  React.useEffect(() => {
    if (viewState.kind !== 'loading') return;
    const timer = setTimeout(() => {
      console.log(
        `[karyavali] J3 still loading project=${projectId} docLoading=${projectState.loading} listedProjects=${allCount}`,
      );
    }, 5000);
    return () => clearTimeout(timer);
  }, [viewState.kind, projectId, projectState.loading, allCount]);
  const project = viewState.kind === 'ready' ? viewState.project : null;
  const tasksState = useBoardTasks(projectId);
  const { pins, projects: pinnedProjects, tasks: pinnedTasks } = usePinLookup();
  const failedIds = useWriteErrors((s) => s.errors);
  const prefs = useProjectPrefs(projectId);
  const filters: BoardFilters = React.useMemo(
    () => ({ ...DEFAULT_FILTERS, ...prefs.filters }),
    [prefs.filters],
  );
  const setFilters = (next: BoardFilters) => useBoardPrefs.getState().setFilters(projectId, next);

  const [now] = React.useState(() => Date.now());
  const [search, setSearch] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [columnMenu, setColumnMenu] = React.useState<Column | null>(null);
  const [statusEditor, setStatusEditor] = React.useState<StatusEditorState>(null);
  const [deleteStatus, setDeleteStatus] = React.useState<Column | null>(null);
  const [archiveDone, setArchiveDone] = React.useState<Column | null>(null);
  const [page, setPage] = React.useState(0);

  const view = prefs.view;
  const manual = filters.sort === 'manual';
  // M2a roles (ux-spec 12.1, 12.15): Viewers only look; status editing stays with the Owner.
  const { role, permissions } = useProjectRole(project);
  const canEdit = !!project && !project.archived && permissions.editTasks;
  const isOwner = !!project && project.ownerId === pid;
  const viewerNote = projectFootnote(project, role);
  const shared = !!project && !project.personal;
  const memberIds = React.useMemo(() => project?.memberIds ?? [], [project?.memberIds]);

  const allTasks = tasksState.data;
  const topLevel = React.useMemo(() => allTasks.filter((t) => !t.parentId), [allTasks]);
  // M2: everyone on the project (members and assignees) for facepiles, Mine and the People filter.
  const peopleIds = React.useMemo(
    () => [...new Set([...memberIds, ...allTasks.flatMap((t) => t.assigneeIds)])],
    [memberIds, allTasks],
  );
  const directory = usePersonDirectory(peopleIds);
  const completion = useTaskCompletion();
  // Saved filters of this project (12.14): chips first in the row, "Save filter…" in J4.
  const saved = useSavedFilters('project', projectId);
  const currentQuery = React.useMemo(() => boardToQuery(filters), [filters]);
  const savedManager = useSavedFilterManager({
    scope: 'project',
    projectId,
    all: saved.all,
    currentQuery,
  });
  const canSaveFilter = boardDiffersFromDefault(filters) && saved.place.length < SAVED_FILTER_LIMIT;
  const resolveBlocker = React.useMemo(
    () => blockerResolver(allTasks, () => project),
    [allTasks, project],
  );
  const columns = React.useMemo(() => project?.columns ?? [], [project?.columns]);

  const groups = React.useMemo(
    () => groupByColumn(columns, topLevel, filters, now, search, project?.key ?? ''),
    [columns, topLevel, filters, now, search, project?.key],
  );

  const failed = React.useMemo(
    () => new Set(failedIds.map((e) => e.taskId).filter((id): id is string => !!id)),
    [failedIds],
  );
  const infos = React.useMemo(() => {
    const map = new Map<string, CardInfo>();
    if (!project) return map;
    const ctx = {
      projectKey: project.key,
      columns,
      tags: project.tags,
      children: childrenByParent(allTasks),
      pinned: pinnedTasks,
      failed,
      nowMs: now,
      person: (id: string) => {
        const p = directory.get(id);
        return { name: p.name, avatarUrl: p.avatarUrl, dormant: p.dormant };
      },
    };
    for (const t of topLevel) map.set(t.id, cardInfo(t, ctx));
    return map;
  }, [project, columns, allTasks, topLevel, pinnedTasks, failed, now, directory]);

  const visible = React.useMemo(
    () => new Map(groups.map((g) => [g.column.id, g.tasks] as const)),
    [groups],
  );

  const actions = useTaskActions({
    project,
    tasks: allTasks,
    visible,
    pins,
    pinned: pinnedTasks,
    canEdit,
    manual,
    viewerId: pid,
    completion,
    resolveBlocker,
  });

  const matchCount = React.useMemo(
    () =>
      topLevel.filter((t) => matchesFilters(t, filters, now, search, project?.key ?? '')).length,
    [topLevel, filters, now, search, project?.key],
  );

  // Announce result counts when filters change (§17 live regions).
  const filterCount = countActiveFilters(filters);
  React.useEffect(() => {
    if (filterCount > 0 || search) {
      AccessibilityInfo.announceForAccessibility(fmt(BS.filters.count, { n: matchCount }));
    }
  }, [filterCount, matchCount, search]);

  const listSections: ListSectionModel[] = React.useMemo(() => {
    if (!project) return [];
    if (filters.group === 'status') {
      return groups.map((g) => ({
        key: g.column.id,
        title: g.column.name,
        category: g.column.category,
        columnId: g.column.id,
        tasks: g.tasks,
      }));
    }
    const visibleTasks = topLevel.filter((t) =>
      matchesFilters(t, filters, now, search, project.key),
    );
    return groupForList(visibleTasks, filters.group, filters, now, project.tags).map((s) => ({
      key: `${filters.group}:${s.key}`,
      title: s.title,
      tasks: s.tasks,
    }));
  }, [project, filters, groups, topLevel, now, search]);

  // Done-type sections start collapsed when they hold more than 5 tasks (unless toggled).
  const collapsed = React.useMemo(() => {
    const set = new Set(prefs.collapsed);
    for (const s of listSections) {
      if (s.category === 'done' && s.tasks.length > 5 && !prefs.touched.includes(s.key)) {
        set.add(s.key);
      }
    }
    return set;
  }, [prefs.collapsed, prefs.touched, listSections]);

  const onAction = React.useCallback(
    (task: TaskDoc, action: CardAction) => actions.handle(task, action),
    [actions],
  );

  const onDrop = React.useCallback(
    (task: TaskDoc, columnId: string, index: number) => {
      if (!project) return;
      const siblings = (visible.get(columnId) ?? []).filter((t) => t.id !== task.id);
      if (!manual && columnId === task.columnId) return;
      // Sorted view: only moves between statuses; the card lands in its sorted place.
      const order = manual
        ? orderAtIndex(siblings, index)
        : orderAtEnd(allTasks.filter((t) => t.columnId === columnId));
      // Into Done: "Complete while blocked?" / "Complete for everyone?" first (F3); Cancel leaves
      // the card where it was.
      completion.moveTo(project, task, columnId, {
        resolveBlocker,
        write: () => moveTask(project, task, columnId, order),
      });
    },
    [project, visible, manual, allTasks, completion, resolveBlocker],
  );

  const addTaskIn = React.useCallback(
    (columnId?: string) => openQuickAdd({ projectId, ...(columnId ? { columnId } : {}) }),
    [projectId],
  );

  // ---------- header ----------
  const headerTitle = () =>
    project ? (
      <Pressable
        testID={TestIds.project.title}
        onPress={() => router.push(projectSubHref(projectId, 'settings'))}
        role="button"
        accessibilityLabel={`${project.name}${isFiltered(filters, search) ? `, ${BS.filtered}` : ''}`}
        accessibilityHint={BS.projectMenu.settings}
        className="min-h-12 shrink flex-row items-center gap-2"
      >
        <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={24} />
        <View className="shrink">
          <Text variant="headline" numberOfLines={1}>
            {project.name}
          </Text>
          {isFiltered(filters, search) ? (
            <Text variant="caption" className="text-muted-foreground">
              {BS.filtered}
            </Text>
          ) : null}
        </View>
      </Pressable>
    ) : (
      // Still loading and not in the list yet: keep a header (back button + placeholder title).
      <Skeleton className="h-5 w-40" />
    );

  const headerRight = () =>
    project ? (
      <View className="flex-row items-center">
        <Pressable
          testID={TestIds.project.searchButton}
          onPress={() => setSearching(true)}
          role="button"
          accessibilityLabel={BS.searchInProject}
          className="size-12 items-center justify-center"
        >
          <Icon as={Search} size={22} className="text-primary" />
        </Pressable>
        <Pressable
          testID={TestIds.project.moreButton}
          onPress={() => setMenuOpen(true)}
          role="button"
          accessibilityLabel={BS.more}
          className="size-12 items-center justify-center"
        >
          <Icon as={Ellipsis} size={22} className="text-primary" />
        </Pressable>
      </View>
    ) : null;

  const screenOptions = { title: project?.name ?? '', headerTitle, headerRight };

  // ---------- states ----------
  // Skeleton only while there is no project at all; tasks fill in when they arrive.
  if (viewState.kind === 'loading') {
    return (
      <View testID={TestIds.project.screen} className="flex-1 bg-background">
        <Stack.Screen options={screenOptions} />
        <View
          testID={TestIds.project.skeleton}
          className="gap-3 p-4"
          accessible
          accessibilityLabel={BS.newTask}
        >
          <Skeleton className="h-10 w-full rounded-lg" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </View>
      </View>
    );
  }

  if (!project) {
    return (
      <View testID={TestIds.project.screen} className="flex-1 bg-background">
        <Stack.Screen options={{ title: '', headerTitle: () => null, headerRight: () => null }} />
        <EmptyState
          testID={TestIds.project.unavailable}
          icon={FolderX}
          title={BS.unavailable.title}
          body={BS.unavailable.body}
          action={{
            label: BS.unavailable.action,
            testID: TestIds.project.goToProjects,
            onPress: () => router.replace(PROJECTS_HREF),
          }}
        />
      </View>
    );
  }

  const projectPinned = pinnedProjects.has(project.id);
  const menuActions: SheetAction[] = [
    ...(shared
      ? [
          {
            key: 'members',
            label: MS.menu.members,
            icon: UsersRound,
            testID: TestIds.memberEntry.projectMenuMembers,
            onPress: () => router.push(membersHref(projectId)),
          },
        ]
      : []),
    {
      key: 'settings',
      label: BS.projectMenu.settings,
      icon: Settings,
      testID: TestIds.project.menuSettings,
      onPress: () => router.push(projectSubHref(projectId, 'settings')),
    },
    {
      key: 'archived',
      label: BS.projectMenu.archivedTasks,
      icon: Archive,
      testID: TestIds.project.menuArchivedTasks,
      onPress: () => router.push(projectSubHref(projectId, 'archived')),
    },
    {
      key: 'deleted',
      label: BS.projectMenu.deletedTasks,
      icon: Trash2,
      testID: TestIds.project.menuDeletedTasks,
      onPress: () => router.push(projectSubHref(projectId, 'deleted')),
    },
    {
      key: 'pin',
      label: projectPinned ? BS.projectMenu.unpin : BS.projectMenu.pin,
      icon: projectPinned ? PinOff : Pin,
      testID: TestIds.project.menuPin,
      onPress: () => (projectPinned ? unpinProject(project.id) : pinProject(project.id, pins)),
    },
  ];
  if (isOwner && !project.archived) {
    menuActions.push({
      key: 'archive',
      label: BS.projectMenu.archive,
      icon: Archive,
      destructive: true,
      testID: TestIds.project.menuArchive,
      onPress: () => setArchiveOpen(true),
    });
  }

  const columnIndex = columnMenu ? columns.findIndex((c) => c.id === columnMenu.id) : -1;
  const doneInColumn = columnMenu
    ? topLevel.filter((t) => t.columnId === columnMenu.id).map((t) => t.id)
    : [];
  const columnActions: SheetAction[] = columnMenu
    ? [
        {
          key: 'rename',
          label: BS.columnMenu.rename,
          icon: Pencil,
          testID: TestIds.board.columnMenuItem('rename'),
          onPress: () => setStatusEditor({ mode: 'edit', column: columnMenu }),
        },
        {
          key: 'type',
          label: BS.columnMenu.changeType,
          icon: Shapes,
          testID: TestIds.board.columnMenuItem('type'),
          onPress: () => setStatusEditor({ mode: 'edit', column: columnMenu }),
        },
        {
          key: 'left',
          label: BS.columnMenu.moveLeft,
          icon: ArrowLeft,
          disabled: columnIndex <= 0,
          testID: TestIds.board.columnMenuItem('left'),
          onPress: () => moveColumn(project, columnMenu.id, 'left'),
        },
        {
          key: 'right',
          label: BS.columnMenu.moveRight,
          icon: ArrowRight,
          disabled: columnIndex >= columns.length - 1,
          testID: TestIds.board.columnMenuItem('right'),
          onPress: () => moveColumn(project, columnMenu.id, 'right'),
        },
        {
          key: 'add-after',
          label: BS.columnMenu.addAfter,
          icon: ListPlus,
          testID: TestIds.board.columnMenuItem('add-after'),
          onPress: () => setStatusEditor({ mode: 'add', afterId: columnMenu.id }),
        },
        ...(columnMenu.category === 'done' && doneInColumn.length > 0
          ? [
              {
                key: 'archive-done',
                label: BS.columnMenu.archiveDone,
                icon: Archive,
                testID: TestIds.board.columnMenuItem('archive-done'),
                onPress: () => setArchiveDone(columnMenu),
              },
            ]
          : []),
        {
          key: 'delete',
          label: BS.columnMenu.delete,
          icon: Trash2,
          destructive: true,
          testID: TestIds.board.columnMenuItem('delete'),
          onPress: () => setDeleteStatus(columnMenu),
        },
      ]
    : [];
  // Members (not the Owner) only archive done tasks from a column menu (12.15).
  const visibleColumnActions = isOwner
    ? columnActions
    : columnActions.filter((a) => a.key === 'archive-done');

  const toggleQuick = (chip: QuickChip) =>
    setFilters({
      ...filters,
      quick: filters.quick.includes(chip)
        ? filters.quick.filter((c) => c !== chip)
        : [...filters.quick, chip],
    });
  const toggleTag = (tagId: string) =>
    setFilters({
      ...filters,
      tagIds: filters.tagIds.includes(tagId)
        ? filters.tagIds.filter((t) => t !== tagId)
        : [...filters.tagIds, tagId],
    });
  const clearFilters = () => {
    useBoardPrefs.getState().resetFilters(projectId);
    setSearch('');
  };

  const noTasks = topLevel.length === 0;
  const noResults = !noTasks && matchCount === 0 && isFiltered(filters, search);
  const fabColumn =
    view === 'board'
      ? (groups[Math.min(page, groups.length - 1)]?.column.id ?? undefined)
      : (firstColumnOf(columns, 'open')?.id ?? undefined);

  const subHeader = (
    <View className="gap-2 pb-2 pt-1">
      {project.archived ? (
        <View testID={TestIds.project.archivedNote} className="mx-4 flex-row items-center gap-2">
          <Text variant="footnote" className="flex-1 text-muted-foreground">
            {BS.archivedNote}
          </Text>
          {isOwner ? (
            <Pressable
              testID={TestIds.project.unarchive}
              onPress={() => unarchiveProject(project.id)}
              role="button"
              accessibilityLabel={BS.unarchive}
              className="min-h-12 flex-row items-center gap-1 px-2"
            >
              <Icon as={ArchiveRestore} size={16} className="text-primary" />
              <Text variant="subhead" className="text-primary">
                {BS.unarchive}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View className="mx-4 flex-row items-center gap-2">
        <SegmentedControl
          className="flex-1"
          accessibilityLabel={BS.views.label}
          value={view}
          onChange={(v) => useBoardPrefs.getState().setView(projectId, v)}
          options={[
            { value: 'board', label: BS.views.board, testID: TestIds.project.viewBoard },
            { value: 'list', label: BS.views.list, testID: TestIds.project.viewList },
          ]}
        />
        {shared && memberIds.length >= 2 ? (
          <Facepile
            personIds={memberIds}
            testID={TestIds.memberEntry.projectFacepile}
            onPress={() => router.push(membersHref(projectId))}
          />
        ) : null}
      </View>
      {searching ? (
        <View className="mx-4 flex-row items-center gap-2">
          <View className="min-h-12 flex-1 flex-row items-center gap-2 rounded-md border border-input bg-card px-3">
            <Icon as={Search} size={18} className="text-muted-foreground" />
            <TextInput
              testID={TestIds.project.searchInput}
              autoFocus
              value={search}
              onChangeText={setSearch}
              placeholder={BS.searchPlaceholder}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={BS.searchInProject}
              returnKeyType="search"
              className="min-h-12 flex-1 text-foreground ios:text-body-ios android:text-body-android"
            />
          </View>
          <Pressable
            testID={TestIds.project.searchCancel}
            onPress={() => {
              setSearch('');
              setSearching(false);
            }}
            role="button"
            accessibilityLabel={BS.cancel}
            className="min-h-12 justify-center px-2"
          >
            <Text className="text-primary">{BS.cancel}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 px-4 py-1.5"
        >
          {saved.place.map((f) => (
            <Chip
              key={f.id}
              testID={TestIds.savedFilters.projectChip(f.id)}
              icon={Bookmark}
              label={f.name}
              accessibilityLabel={fmt(BS.savedFilters.chipLabel, { name: f.name })}
              selected={sameQuery(f.query, currentQuery)}
              onPress={() => setFilters(queryToBoard(f.query))}
              onLongPress={() => savedManager.openManage(f)}
            />
          ))}
          <Chip
            testID={TestIds.project.chipFilter}
            icon={SlidersHorizontal}
            label={BS.chips.filter}
            badge={countActiveFilters({ ...filters, quick: [], tagIds: [] }) || undefined}
            selected={countActiveFilters({ ...filters, quick: [], tagIds: [] }) > 0 || !manual}
            onPress={() => setFilterOpen(true)}
          />
          {peopleIds.length >= 2 && pid ? (
            <Chip
              testID={TestIds.project.chip('mine')}
              icon={UsersRound}
              label={BS.chips.mine}
              selected={filters.assigneeIds?.length === 1 && filters.assigneeIds[0] === pid}
              onPress={() =>
                setFilters({
                  ...filters,
                  assigneeIds:
                    filters.assigneeIds?.length === 1 && filters.assigneeIds[0] === pid
                      ? []
                      : [pid],
                })
              }
            />
          ) : null}
          {(['dueSoon', 'overdue', 'high'] as const).map((chip) => (
            <Chip
              key={chip}
              testID={TestIds.project.chip(chip)}
              icon={QUICK_ICONS[chip]}
              label={BS.chips[chip]}
              selected={filters.quick.includes(chip)}
              onPress={() => toggleQuick(chip)}
            />
          ))}
          {Object.entries(project.tags).map(([id, tag]) => (
            <Chip
              key={id}
              testID={TestIds.project.chipTag(id)}
              label={tag.name}
              selected={filters.tagIds.includes(id)}
              onPress={() => toggleTag(id)}
            />
          ))}
        </ScrollView>
      )}
      {!manual ? (
        <Text
          testID={TestIds.project.sortedNote}
          variant="footnote"
          className="mx-4 text-muted-foreground"
        >
          {fmt(BS.sortedNote, { sort: BS.filters.sort[filters.sort] })}
        </Text>
      ) : null}
      {viewerNote ? (
        <Text
          testID={TestIds.project.viewerNote}
          variant="footnote"
          className="mx-4 text-muted-foreground"
        >
          {viewerNote}
        </Text>
      ) : null}
    </View>
  );

  const emptyList = noTasks ? (
    <EmptyState
      icon={Plus}
      title={BS.emptyProject.title}
      body={BS.emptyProject.body}
      titleTestID={TestIds.project.emptyTitle}
      action={
        canEdit
          ? {
              label: BS.emptyProject.action,
              testID: TestIds.project.emptyAddTask,
              onPress: () => addTaskIn(),
            }
          : undefined
      }
    />
  ) : null;

  return (
    <View testID={TestIds.project.screen} className="flex-1 bg-background">
      <Stack.Screen options={screenOptions} />
      {view === 'list' ? null : subHeader}
      {noResults ? (
        <>
          {view === 'list' ? subHeader : null}
          <EmptyState
            testID={TestIds.project.noResults}
            icon={SearchX}
            title={BS.noResults.title}
            body={BS.noResults.body}
            action={{
              label: BS.noResults.action,
              testID: TestIds.project.clearFilters,
              onPress: clearFilters,
            }}
          />
        </>
      ) : view === 'board' ? (
        <BoardView
          groups={groups}
          infos={infos}
          canEdit={canEdit}
          manual={manual}
          emptyProject={noTasks}
          initialPage={page}
          onPageChange={setPage}
          onAction={onAction}
          onDrop={onDrop}
          onAddTask={addTaskIn}
          onAddStatus={() => setStatusEditor({ mode: 'add' })}
          canEditStatuses={isOwner}
          onColumnMenu={setColumnMenu}
        />
      ) : noTasks ? (
        <>
          {subHeader}
          {emptyList}
        </>
      ) : (
        <ListView
          sections={listSections}
          infos={infos}
          collapsed={collapsed}
          canEdit={canEdit}
          canComplete={actions.canWork}
          header={subHeader}
          onToggleSection={(key, collapse) =>
            useBoardPrefs.getState().toggleSection(projectId, key, collapse)
          }
          onAction={onAction}
          onAddTask={addTaskIn}
        />
      )}
      {canEdit ? (
        <QuickAddFab
          testID={TestIds.project.fab}
          context={{ projectId, ...(fabColumn ? { columnId: fabColumn } : {}) }}
        />
      ) : null}

      {actions.element}
      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        onReset={clearFilters}
        count={matchCount}
        showGroup={view === 'list'}
        tags={project.tags}
        people={peopleIds.map((id) => ({ personId: id, name: directory.get(id).name }))}
        canSaveFilter={canSaveFilter}
        onSaveFilter={() => {
          setFilterOpen(false);
          runAfterSheetsClose(() =>
            savedManager.openSave(
              boardSummary(filters, {
                me: pid,
                tagName: (id) => project?.tags[id]?.name ?? null,
                personName: (id) => directory.get(id).name,
              }),
            ),
          );
        }}
      />
      {savedManager.element}
      {completion.element}
      <ActionSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={project.name}
        actions={menuActions}
      />
      <ActionSheet
        open={columnMenu !== null}
        onClose={() => setColumnMenu(null)}
        title={columnMenu?.name}
        actions={visibleColumnActions}
      />
      <EditStatusSheet
        project={project}
        state={statusEditor}
        onClose={() => setStatusEditor(null)}
        onDelete={setDeleteStatus}
      />
      <DeleteStatusDialog
        project={project}
        column={deleteStatus}
        taskCount={deleteStatus ? allTasks.filter((t) => t.columnId === deleteStatus.id).length : 0}
        onClose={() => setDeleteStatus(null)}
      />
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title={fmt(BS.archiveProject.title, { project: project.name })}
        description={BS.archiveProject.body}
        confirmLabel={BS.archiveProject.confirm}
        confirmTestID={TestIds.project.archiveConfirm}
        onConfirm={() => {
          archiveProject(project.id);
          router.back();
        }}
      />
      <ConfirmDialog
        open={archiveDone !== null}
        onClose={() => setArchiveDone(null)}
        title={
          doneCount(archiveDone, topLevel) === 1
            ? BS.archiveDone.titleOne
            : fmt(BS.archiveDone.title, { n: doneCount(archiveDone, topLevel) })
        }
        description={BS.archiveDone.body}
        confirmLabel={BS.archiveDone.confirm}
        confirmTestID={TestIds.board.archiveDoneConfirm}
        onConfirm={() => {
          if (!archiveDone) return;
          archiveTasks(
            project.id,
            topLevel.filter((t) => t.columnId === archiveDone.id).map((t) => t.id),
          );
        }}
      />
    </View>
  );
}

function doneCount(column: Column | null, tasks: readonly TaskDoc[]): number {
  return column ? tasks.filter((t) => t.columnId === column.id).length : 0;
}
