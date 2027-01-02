import { Stack, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Ellipsis,
  FolderX,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Settings,
  Trash2,
  SearchX,
  ListPlus,
  Layers,
  ChevronsDownUp,
  ChevronsUpDown,
  CloudOff,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, useWindowDimensions, View } from 'react-native';

import { approverOf, firstColumnOf, SAVED_FILTER_LIMIT, type Column } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { HeaderIconButton } from '@/components/navigation/header-buttons';
import { HEADER_TITLE_VARIANT, headerTitleMinScale } from '@/components/navigation/header-title';
import { SearchFilterBar, searchFilterBarTestIDs } from '@/components/search-filter-bar';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveTasks,
  countActiveFilters,
  DEFAULT_FILTERS,
  groupByColumn,
  groupForList,
  isFiltered,
  localNoonOfDay,
  fieldIdOf,
  foldQuickChips,
  matchesFilters,
  moveColumn,
  moveTask,
  orderAtEnd,
  orderAtIndex,
  pinProject,
  placeLinkedTask,
  sortTasks,
  taskDueMs,
  unarchiveProject,
  unpinProject,
  useAllProjects,
  useBoardTasks,
  usePinLookup,
  useProject,
  useProjectRole,
  useSharedProject,
  useWriteErrors,
  type BoardFilters,
  type TaskDoc,
} from '@/data';
import { moveSavedFilterDoc, useSavedFilters } from '@/data/saved-filters';
import {
  BulkBar,
  SelectButton,
  SelectionContext,
  selectionKey,
  useSelection,
  type BulkTask,
} from '@/features/bulk';
import { useFieldPickers } from '@/features/fields/components/use-field-pickers';
import { Facepile, membersHref } from '@/features/members';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import {
  DeleteStatusDialog,
  EditStatusSheet,
  type StatusEditorState,
} from '@/features/projects/components/status-editors';
import { blockerResolver, useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { NewTaskFab } from '@/features/tasks/components/new-task-fab';
import * as taskActions from '@/features/tasks/data/task-actions';
import { useNudgeEveryone } from '@/features/tasks/hooks/use-nudge-everyone';
import { newTaskHref } from '@/features/tasks/new-task';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useRouter } from '@/hooks/use-router';
import { useStableCallback } from '@/hooks/use-stable-callback';
import { S, fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { SharedProjectScreen } from './shared-project-screen';
import { BoardView, type CardAction, type SwimlaneProps } from '../components/board-view';
import { CalendarView } from '../components/calendar-view';
import { FilterSheet, SortSheet } from '../components/filter-sheet';
import { ListView, type ListSectionModel } from '../components/list-view';
import { useSavedFilterManager } from '../components/saved-filter-dialogs';
import { TableColumnsSheet } from '../components/table-columns-sheet';
import { TableView } from '../components/table-view';
import { useTaskActions } from '../components/task-actions';
import { TaskPickerSheet } from '../components/task-picker-sheet';
import { useTaskPickers } from '../components/use-task-pickers';
import { viewMenuSection } from '../components/view-switcher';
import { rescheduleTo } from '../domain/calendar';
import { projectFootnote } from '../domain/card';
import { cardInfo, childrenByParent, type CardInfo } from '../domain/card';
import { projectViewState } from '../domain/project-view-state';
import {
  boardDiffersFromDefault,
  boardSummary,
  boardToQuery,
  queryToBoard,
  savedBoardActive,
} from '../domain/saved-filter-query';
import { buildSwimlanes, defaultLanesBy } from '../domain/swimlanes';
import { nextHeaderSort, visibleColumns, type CellContext } from '../domain/table';
import { LS } from '../m3-strings';
import { projectSubHref, PROJECTS_HREF, taskHref as taskHrefString } from '../navigation';
import { useBoardPrefs, useProjectPrefs } from '../stores/board-prefs';
import { BS } from '../strings';

/**
 * J3 Project screen: Board view and List view of one project, the search / filter / sort bar
 * (F-5h: search box, Filter sheet with saved filters at the top, Sort sheet), project ⋯ menu, column menus, the floating "+" (New task with
 * the status in view) and the card / row menus.
 */
export function ProjectScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const shared = useSharedProject(projectId);
  // Opened with tasks only (KD-79). It stays that screen when the last task is taken away, and
  // changes to the full one when I am added to the project.
  const [sharedId, setSharedId] = React.useState<string | null>(null);
  if (shared.project && sharedId !== projectId) setSharedId(projectId);
  return !shared.member && (shared.project || sharedId === projectId) ? (
    <SharedProjectScreen shared={shared} />
  ) : (
    <MemberProjectScreen />
  );
}

function MemberProjectScreen() {
  const { projectId: rawId } = useLocalSearchParams<{ projectId: string }>();
  const projectId = rawId ?? '';
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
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
  // F-5h: quick chips stored before the bar are shown as Due / Priority choices.
  const filters: BoardFilters = React.useMemo(
    () => foldQuickChips({ ...DEFAULT_FILTERS, ...prefs.filters }),
    [prefs.filters],
  );
  const setFilters = (next: BoardFilters) => useBoardPrefs.getState().setFilters(projectId, next);

  const [now] = React.useState(() => Date.now());
  const [search, setSearch] = React.useState('');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [sortOpen, setSortOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [columnMenu, setColumnMenu] = React.useState<Column | null>(null);
  const [statusEditor, setStatusEditor] = React.useState<StatusEditorState>(null);
  const [deleteStatus, setDeleteStatus] = React.useState<Column | null>(null);
  const [archiveDone, setArchiveDone] = React.useState<Column | null>(null);
  const [page, setPage] = React.useState(0);
  // M3 (12A.5, 12A.10–12A.12): T17, J17, lane menu, Calendar's selected day.
  const [taskPickerOpen, setTaskPickerOpen] = React.useState(false);
  const [columnsOpen, setColumnsOpen] = React.useState(false);
  const [laneMenuOpen, setLaneMenuOpen] = React.useState(false);
  const [calendarDay, setCalendarDay] = React.useState<string | null>(null);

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
  // KD-91: a subtask waits like any task, so that filter lists them too.
  const filterable = filters.waitingForApproval ? allTasks : topLevel;
  // M2: everyone on the project (members and assignees) for facepiles, Mine and the People filter.
  const peopleIds = React.useMemo(
    () => [...new Set([...memberIds, ...allTasks.flatMap((t) => t.assigneeIds)])],
    [memberIds, allTasks],
  );
  const directory = usePersonDirectory(peopleIds);
  const completion = useTaskCompletion();
  // Saved filters of this project (12.14, D12/D13): at the top of the Filter sheet.
  const saved = useSavedFilters('project', projectId);
  const currentQuery = React.useMemo(() => boardToQuery(filters), [filters]);
  const activeSaved = saved.place.find((f) => savedBoardActive(f.query, currentQuery)) ?? null;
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
  // M4 custom fields (12B.6): filters, sort, List grouping, lanes, Table columns and search.
  const fieldDefs = project?.fieldDefs;
  const fieldPickers = useFieldPickers(project);

  const groups = React.useMemo(
    () =>
      groupByColumn(
        columns,
        filterable,
        filters,
        now,
        search,
        project?.key ?? '',
        fieldDefs,
        project,
      ),
    [columns, filterable, filters, now, search, project, fieldDefs],
  );

  const failed = React.useMemo(
    () => new Set(failedIds.map((e) => e.taskId).filter((id): id is string => !!id)),
    [failedIds],
  );
  // KD-91: "Waiting for approval" is offered where something can wait.
  const hasApprover = React.useMemo(
    () => allTasks.some((t) => approverOf(t, project) !== null),
    [allTasks, project],
  );
  const infos = React.useMemo(() => {
    const map = new Map<string, CardInfo>();
    if (!project) return map;
    const ctx = {
      projectKey: project.key,
      approval: project,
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
    // Every live task (the Calendar also lists subtasks with a due date, 12A.11).
    for (const t of allTasks) map.set(t.id, cardInfo(t, ctx));
    return map;
  }, [project, columns, allTasks, pinnedTasks, failed, now, directory]);

  const visible = React.useMemo(
    () => new Map(groups.map((g) => [g.column.id, g.tasks] as const)),
    [groups],
  );

  // KD-49 "Nudge everyone" (J3 ⋯, 12.4.13): Owners and Members of a shared, unarchived project.
  const nudgePerson = React.useCallback((id: string) => directory.get(id), [directory]);
  const nudgeEveryone = useNudgeEveryone({
    project,
    role,
    viewerId: pid,
    tasks: allTasks,
    person: nudgePerson,
    nowMs: now,
  });

  const myProjectIds = React.useMemo(() => new Set(allProjects.map((p) => p.id)), [allProjects]);
  const pickers = useTaskPickers({
    project,
    tasks: allTasks,
    canEdit,
    isOwner,
    completion,
    resolveBlocker,
  });
  const matchCount = React.useMemo(
    () =>
      filterable.filter((t) =>
        matchesFilters(t, filters, now, search, project?.key ?? '', fieldDefs, project),
      ).length,
    [filterable, filters, now, search, project, fieldDefs],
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
    const visibleTasks = filterable.filter((t) =>
      matchesFilters(t, filters, now, search, project.key, fieldDefs, project),
    );
    return groupForList(visibleTasks, filters.group, filters, now, project.tags, fieldDefs).map(
      (s) => ({
        key: `${filters.group}:${s.key}`,
        title: s.title,
        tasks: s.tasks,
      }),
    );
  }, [project, filters, groups, filterable, now, search, fieldDefs]);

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

  // ---------- selecting (KD-48) ----------
  const tableTasks = React.useMemo(
    () =>
      sortTasks(
        filterable.filter((t) =>
          matchesFilters(t, filters, now, search, project?.key ?? '', fieldDefs, project),
        ),
        filters.sort,
        filters.direction,
        fieldDefs,
      ),
    [filterable, filters, now, search, project, fieldDefs],
  );
  // Every task the filter shows, folded groups included, in the order of the view…
  const shownKeys = React.useMemo(
    () =>
      (view === 'list'
        ? listSections.flatMap((s) => s.tasks)
        : view === 'table'
          ? tableTasks
          : groups.flatMap((g) => g.tasks)
      ).map(selectionKey),
    [view, listSections, tableTasks, groups],
  );
  // …and the ones with a row, for Shift-click.
  const rowKeys = React.useMemo(
    () =>
      view === 'list'
        ? listSections
            .filter((s) => !collapsed.has(s.key))
            .flatMap((s) => s.tasks.map(selectionKey))
        : shownKeys,
    [view, listSections, collapsed, shownKeys],
  );
  const tasksByKey = React.useMemo(
    () => new Map(allTasks.map((t) => [selectionKey(t), t])),
    [allTasks],
  );
  const selection = useSelection(shownKeys, rowKeys, tasksState.fromCache ? tasksByKey : null);
  const itemOf = React.useCallback(
    (key: string): BulkTask | null => {
      const task = tasksByKey.get(key);
      return task ? { task, project, role } : null;
    },
    [tasksByKey, project, role],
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
    myProjectIds,
    // J15 row menu: "Change due date" (the non-drag path, 12A.11).
    // Calendar has no selecting (KD-48).
    onSelect: view === 'calendar' ? undefined : (t) => selection.start(selectionKey(t)),
    onChangeDue: view === 'calendar' ? (t) => pickers.open(t, 'due') : undefined,
  });

  // While selecting, whatever would open, complete or show the menu of a task only ticks it.
  // Stable, so opening a menu does not redraw every row and card (KD-92).
  const onAction = useStableCallback((task: TaskDoc, action: CardAction) => {
    if (!selection.active) actions.handle(task, action);
    else if (action.kind === 'open') selection.toggle(selectionKey(task), action.range);
    else if (action.kind === 'complete') selection.toggle(selectionKey(task));
    else selection.start(selectionKey(task));
  });

  const onDrop = React.useCallback(
    (task: TaskDoc, columnId: string, index: number) => {
      if (!project) return;
      const siblings = (visible.get(columnId) ?? []).filter((t) => t.id !== task.id);
      if (!manual && columnId === task.columnId) return;
      // Sorted view: only moves between statuses; the card lands in its sorted place.
      const order = manual
        ? orderAtIndex(siblings, index)
        : orderAtEnd(allTasks.filter((t) => t.columnId === columnId));
      // Linked task: placement only (BoardView already refused other statuses, 12A.6).
      if (task.kind === 'mirror') {
        placeLinkedTask(project, task, columnId, order);
        return;
      }
      // Into Done: "Complete while blocked?" / "Complete for everyone?" first (F3); Cancel leaves
      // the card where it was.
      completion.moveTo(project, task, columnId, {
        resolveBlocker,
        write: () => moveTask(project, task, columnId, order),
      });
    },
    [project, visible, manual, allTasks, completion, resolveBlocker],
  );

  // Swimlanes: drag changes the status only, appended in the target status (12A.12).
  const onLaneDrop = React.useCallback(
    (task: TaskDoc, columnId: string) => {
      if (!project || columnId === task.columnId) return;
      const order = orderAtEnd(allTasks.filter((t) => t.columnId === columnId));
      if (task.kind === 'mirror') {
        placeLinkedTask(project, task, columnId, order);
        return;
      }
      completion.moveTo(project, task, columnId, {
        resolveBlocker,
        write: () => moveTask(project, task, columnId, order),
      });
    },
    [project, allTasks, completion, resolveBlocker],
  );

  // ---------- M3 views (12A.10–12A.12) ----------
  const tableColumns = React.useMemo(
    () => visibleColumns(prefs.tableColumns ?? null, peopleIds.length, fieldDefs),
    [prefs.tableColumns, peopleIds.length, fieldDefs],
  );
  const cellCtx: CellContext = React.useMemo(
    () => ({
      projectKey: project?.key ?? '',
      statusName: (columnId, category) =>
        columns.find((c) => c.id === columnId)?.name ?? BS.status[category],
      tags: project?.tags ?? {},
      personName: (id) => directory.get(id).name,
      nowMs: now,
      fieldDefs,
    }),
    [project?.key, project?.tags, columns, directory, now, fieldDefs],
  );
  const calendarTasks = React.useMemo(
    () =>
      allTasks.filter((t) =>
        matchesFilters(t, filters, now, search, project?.key ?? '', fieldDefs, project),
      ),
    [allTasks, filters, now, search, project, fieldDefs],
  );
  const storedLanes = prefs.lanesBy ?? null;
  // A lanes field deleted since (or no longer Select) falls back to the default.
  const lanesField = storedLanes ? fieldIdOf(storedLanes) : null;
  const lanesBy =
    storedLanes && (!lanesField || fieldDefs?.[lanesField]?.deletedAt == null)
      ? lanesField && fieldDefs?.[lanesField]?.type !== 'select'
        ? defaultLanesBy(peopleIds.length)
        : storedLanes
      : defaultLanesBy(peopleIds.length);
  const swimlaneModel = React.useMemo(
    () =>
      view === 'swimlanes'
        ? buildSwimlanes(groups, lanesBy, {
            me: pid,
            personName: (id) => directory.get(id).name,
            tags: project?.tags ?? {},
            fieldDefs,
          })
        : null,
    [view, groups, lanesBy, pid, directory, project?.tags, fieldDefs],
  );
  const collapsedLanes = React.useMemo(
    () => new Set(prefs.collapsedLanes ?? []),
    [prefs.collapsedLanes],
  );
  const swimlanes: SwimlaneProps | undefined = swimlaneModel
    ? {
        lanes: swimlaneModel.lanes,
        cells: swimlaneModel.cells,
        collapsed: collapsedLanes,
        onToggle: (key) =>
          useBoardPrefs
            .getState()
            .setCollapsedLanes(
              projectId,
              collapsedLanes.has(key)
                ? [...collapsedLanes].filter((k) => k !== key)
                : [...collapsedLanes, key],
            ),
        onCollapseAll: () =>
          useBoardPrefs.getState().setCollapsedLanes(
            projectId,
            swimlaneModel.lanes.map((l) => l.key),
          ),
        onExpandAll: () => useBoardPrefs.getState().setCollapsedLanes(projectId, []),
        onLaneMenu: () => setLaneMenuOpen(true),
      }
    : undefined;

  const addTaskIn = React.useCallback(
    (columnId?: string) =>
      router.push(newTaskHref({ projectId, ...(columnId ? { columnId } : {}) })),
    [projectId, router],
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
          {/* The same title style as every pushed screen (audit P15): title-large on Android. */}
          <Text
            variant={HEADER_TITLE_VARIANT}
            numberOfLines={1}
            adjustsFontSizeToFit={fontScale > 1}
            minimumFontScale={headerTitleMinScale(fontScale)}
          >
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
        {/* F-5f: the facepile moved here from the removed view-switcher row (12.15). */}
        {shared && memberIds.length >= 2 ? (
          <Facepile
            personIds={memberIds}
            testID={TestIds.memberEntry.projectFacepile}
            onPress={() => router.push(membersHref(projectId))}
          />
        ) : null}
        <HeaderIconButton
          icon={Ellipsis}
          testID={TestIds.project.moreButton}
          onPress={() => setMenuOpen(true)}
          disabled={selection.active}
          label={BS.more}
        />
      </View>
    ) : null;

  // `title` stays empty: headerTitle draws the name. On Android, react-native-screens latches an
  // empty title into a zero title inset; a project that is ready on the first render (shared
  // listeners) would otherwise get the wider inset and its header shifts right (tour, 2026-12-13).
  const screenOptions = { title: '', headerTitle, headerRight };
  useDocumentTitle(project?.name);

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
          <Skeleton className="h-10 w-full rounded-control" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-control" />
          ))}
        </View>
      </View>
    );
  }

  if (!project) {
    const stalled = viewState.kind === 'stalled';
    return (
      <View testID={TestIds.project.screen} className="flex-1 bg-background">
        <Stack.Screen options={{ title: '', headerTitle: () => null, headerRight: () => null }} />
        <EmptyState
          testID={stalled ? TestIds.project.stalled : TestIds.project.unavailable}
          icon={stalled ? CloudOff : FolderX}
          title={stalled ? BS.stalled.title : BS.unavailable.title}
          body={stalled ? BS.stalled.body : BS.unavailable.body}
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
  // F-5r: Members, Archived tasks, Deleted tasks and Archive project live in Project settings.
  const menuActions: SheetAction[] = [
    // M3 T17 (12A.18): Owner and Members, not on archived projects.
    ...(canEdit
      ? [
          {
            key: 'add-linked',
            label: LS.taskPicker.menuItem,
            icon: Layers,
            testID: TestIds.taskPicker.menuItem,
            onPress: () => setTaskPickerOpen(true),
          },
        ]
      : []),
    ...(nudgeEveryone.action ? [nudgeEveryone.action] : []),
    {
      key: 'settings',
      label: BS.projectMenu.settings,
      icon: Settings,
      testID: TestIds.project.menuSettings,
      onPress: () => router.push(projectSubHref(projectId, 'settings')),
    },
    {
      key: 'pin',
      label: projectPinned ? BS.projectMenu.unpin : BS.projectMenu.pin,
      icon: projectPinned ? PinOff : Pin,
      testID: TestIds.project.menuPin,
      onPress: () => (projectPinned ? unpinProject(project.id) : pinProject(project.id, pins)),
    },
  ];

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

  const clearFilters = () => {
    useBoardPrefs.getState().resetFilters(projectId);
    setSearch('');
  };

  const sortName = fieldIdOf(filters.sort)
    ? (fieldDefs?.[fieldIdOf(filters.sort) as string]?.name ?? '')
    : BS.filters.sort[filters.sort as keyof typeof BS.filters.sort];
  const noTasks = topLevel.length === 0;
  // KD-66: no tasks here, and the server has not said there are none. A project that never had a
  // task (its next number is still 1) is empty for sure.
  const waitingForTasks =
    tasksState.data.length === 0 &&
    (tasksState.loading || !!tasksState.unconfirmed) &&
    (project?.nextNumber ?? 1) > 1;
  const noResults = !noTasks && matchCount === 0 && isFiltered(filters, search);
  const fabColumn =
    view === 'board' || view === 'swimlanes'
      ? (groups[Math.min(page, groups.length - 1)]?.column.id ?? undefined)
      : (firstColumnOf(columns, 'open')?.id ?? undefined);
  // Calendar: the floating "+" sets the selected day as the due date (12A.9).
  const fabDue =
    view === 'calendar' && calendarDay ? (localNoonOfDay(calendarDay) ?? undefined) : undefined;

  const filtered = isFiltered(filters, search);
  const hasNotes = project.archived || !manual || !!viewerNote;
  const bulkBar = (
    <BulkBar
      className="mx-gutter"
      selection={selection}
      itemOf={itemOf}
      tasksIn={() => allTasks}
      single={{
        complete: (t, onDone) => actions.handle(t, { kind: 'complete' }, onDone),
        move: (t, columnId, onDone) => actions.handle(t, { kind: 'move', columnId }, onDone),
      }}
      menuFor={(t) => actions.menuFor(t, selection.stop)}
      filter={filtered ? { shown: shownKeys.length, total: filterable.length } : null}
    />
  );
  // List and Table scroll their header away: there the bar leaves it and stays at the top.
  const barFixed = selection.active && (view === 'list' || view === 'table');

  const subHeader = (
    <View
      testID={TestIds.project.subHeader}
      className={cn('gap-2 pb-2', barFixed ? (hasNotes ? 'pt-2' : undefined) : 'pt-1')}
    >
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
              <Icon as={ArchiveRestore} size="sm" className="text-primary" />
              <Text variant="subhead" className="text-primary">
                {BS.unarchive}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {selection.active ? (
        barFixed ? null : (
          bulkBar
        )
      ) : (
        <SearchFilterBar
          className="mx-gutter"
          search={search}
          onSearchChange={setSearch}
          placeholder={BS.searchPlaceholder}
          searchLabel={BS.searchInProject}
          testIDs={searchFilterBarTestIDs('project')}
          onFilterPress={() => setFilterOpen(true)}
          filterCount={filterCount}
          activeSavedFilter={activeSaved?.name ?? null}
          // Calendar has no sort (12A.9); its sheet would be empty.
          onSortPress={view === 'calendar' ? undefined : () => setSortOpen(true)}
          activeSort={manual ? null : sortName}
          trailing={
            view !== 'calendar' && shownKeys.length > 0 ? (
              <SelectButton place="project" onPress={() => selection.start()} />
            ) : null
          }
        />
      )}
      {!manual ? (
        <Text
          testID={TestIds.project.sortedNote}
          variant="footnote"
          className="mx-4 text-muted-foreground"
        >
          {fmt(BS.sortedNote, { sort: sortName })}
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
    <SelectionContext.Provider value={selection}>
      <View testID={TestIds.project.screen} className="flex-1 bg-background">
        <Stack.Screen options={screenOptions} />
        {barFixed ? <View className="pt-1">{bulkBar}</View> : null}
        {view === 'board' || view === 'swimlanes' ? subHeader : null}
        {waitingForTasks ? (
          <>
            {view === 'board' || view === 'swimlanes' ? null : subHeader}
            <TasksSkeleton />
          </>
        ) : noResults && view !== 'calendar' ? (
          <>
            {view === 'board' || view === 'swimlanes' ? null : subHeader}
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
        ) : view === 'calendar' ? (
          <CalendarView
            tasks={calendarTasks}
            infos={infos}
            canEdit={canEdit}
            header={subHeader}
            nowMs={now}
            noResults={
              noResults ? (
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
              ) : null
            }
            onAction={onAction}
            onReschedule={(task, key) => {
              const next = rescheduleTo(task, key);
              taskActions.setDate(task, 'due', next.dueAt, next.dueHasTime, taskDueMs(task));
            }}
            onAddTask={(key) =>
              router.push(newTaskHref({ projectId, dueMs: localNoonOfDay(key) ?? undefined }))
            }
            onSelectDay={setCalendarDay}
          />
        ) : view === 'table' ? (
          noTasks ? (
            <>
              {subHeader}
              {emptyList}
            </>
          ) : (
            <TableView
              tasks={tableTasks}
              columns={tableColumns}
              filters={filters}
              ctx={cellCtx}
              canEdit={canEdit}
              canWork={actions.canWork}
              header={subHeader}
              onHeaderSort={(key) => {
                const next = nextHeaderSort(filters, key, fieldDefs);
                if (next) setFilters({ ...filters, ...next });
              }}
              onColumns={() => setColumnsOpen(true)}
              onOpen={(t, range) => onAction(t, { kind: 'open', range })}
              onHold={(t, kind) => onAction(t, { kind })}
              onComplete={(t) => onAction(t, { kind: 'complete' })}
              onEdit={(t, kind) => pickers.open(t, kind)}
              onEditField={(t, fieldId) => {
                // Text and Number edit in T3, scrolled to the row with its field focused (12B.6).
                const type = fieldDefs?.[fieldId]?.type;
                if (type === 'text' || type === 'number')
                  router.push(
                    `${taskHrefString(projectId, t.id)}?field=${encodeURIComponent(fieldId)}` as never,
                  );
                else fieldPickers.open(t, fieldId);
              }}
              onAddTask={() => addTaskIn()}
            />
          )
        ) : view === 'board' || view === 'swimlanes' ? (
          <BoardView
            groups={groups}
            infos={infos}
            canEdit={canEdit}
            manual={view === 'board' && manual}
            emptyProject={noTasks}
            initialPage={page}
            onPageChange={setPage}
            onAction={onAction}
            onDrop={view === 'swimlanes' ? onLaneDrop : onDrop}
            swimlanes={swimlanes}
            onAddTask={addTaskIn}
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
        {canEdit && !selection.active ? (
          <NewTaskFab
            testID={TestIds.project.fab}
            context={{
              projectId,
              ...(fabColumn && view !== 'calendar' ? { columnId: fabColumn } : {}),
              ...(fabDue != null ? { dueMs: fabDue } : {}),
            }}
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
          tags={project.tags}
          fieldDefs={fieldDefs}
          people={peopleIds.map((id) => ({ personId: id, name: directory.get(id).name }))}
          approval={hasApprover}
          me={pid}
          saved={{
            items: saved.place,
            activeId: activeSaved?.id ?? null,
            onApply: (id) => {
              const f = saved.place.find((x) => x.id === id);
              if (f) setFilters(queryToBoard(f.query));
            },
            // F-5e: tapping the selected one clears it (filters, sort and group back to default).
            onClear: () => useBoardPrefs.getState().resetFilters(projectId),
            onMove: (id, direction) => moveSavedFilterDoc(saved.place, { id }, direction),
            onOptions: (id) => {
              const f = saved.place.find((x) => x.id === id);
              if (!f) return;
              setFilterOpen(false);
              runAfterSheetsClose(() => savedManager.openManage(f));
            },
          }}
          canSaveFilter={canSaveFilter}
          onSaveFilter={() => {
            setFilterOpen(false);
            runAfterSheetsClose(() =>
              savedManager.openSave(
                boardSummary(filters, {
                  me: pid,
                  tagName: (id) => project?.tags[id]?.name ?? null,
                  personName: (id) => directory.get(id).name,
                  fieldName: (id) => fieldDefs?.[id]?.name ?? null,
                }),
              ),
            );
          }}
        />
        <SortSheet
          open={sortOpen}
          onClose={() => setSortOpen(false)}
          filters={filters}
          onChange={setFilters}
          showGroup={view === 'list'}
          showSort={view !== 'calendar'}
          lanes={
            view === 'swimlanes'
              ? {
                  value: lanesBy,
                  onChange: (v) => useBoardPrefs.getState().setLanesBy(projectId, v),
                }
              : undefined
          }
          fieldDefs={fieldDefs}
        />
        {savedManager.element}
        {completion.element}
        {nudgeEveryone.element}
        {pickers.element}
        {fieldPickers.element}
        <TaskPickerSheet
          open={taskPickerOpen}
          project={project}
          holderTasks={allTasks}
          onClose={() => setTaskPickerOpen(false)}
        />
        <TableColumnsSheet
          open={columnsOpen}
          columns={tableColumns}
          onChange={(next) => useBoardPrefs.getState().setTableColumns(projectId, next)}
          onReset={() => useBoardPrefs.getState().setTableColumns(projectId, null)}
          onClose={() => setColumnsOpen(false)}
          fieldDefs={fieldDefs}
        />
        <ActionSheet
          open={laneMenuOpen}
          onClose={() => setLaneMenuOpen(false)}
          title={LS.lanes.title}
          testID={TestIds.swimlanes.laneMenu}
          actions={[
            {
              key: 'collapse',
              label: LS.lanes.collapseAll,
              icon: ChevronsDownUp,
              testID: TestIds.swimlanes.collapseAll,
              onPress: () => swimlanes?.onCollapseAll(),
            },
            {
              key: 'expand',
              label: LS.lanes.expandAll,
              icon: ChevronsUpDown,
              testID: TestIds.swimlanes.expandAll,
              onPress: () => swimlanes?.onExpandAll(),
            },
          ]}
        />
        <ActionSheet
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          title={project.name}
          testID={TestIds.project.menu}
          sections={[
            // F-5f: the view choice lives here instead of a row on the screen. KD-5: a line
            // separates it from the project actions below.
            viewMenuSection(view, (v) => useBoardPrefs.getState().setView(projectId, v)),
            { actions: menuActions },
          ]}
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
          taskCount={
            deleteStatus ? allTasks.filter((t) => t.columnId === deleteStatus.id).length : 0
          }
          onClose={() => setDeleteStatus(null)}
        />
        <ConfirmDialog
          open={archiveDone !== null}
          onClose={() => setArchiveDone(null)}
          title={plural(doneCount(archiveDone, topLevel), {
            one: BS.archiveDone.titleOne,
            other: BS.archiveDone.title,
          })}
          description={BS.archiveDone.body}
          confirmLabel={BS.archiveDone.confirm}
          destructive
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
    </SelectionContext.Provider>
  );
}

function doneCount(column: Column | null, tasks: readonly TaskDoc[]): number {
  return column ? tasks.filter((t) => t.columnId === column.id).length : 0;
}

/** Tasks on their way (KD-66): in place of "No tasks yet" until the server has answered. */
function TasksSkeleton() {
  return (
    <View
      testID={TestIds.project.tasksSkeleton}
      className="gap-3 p-4"
      accessible
      accessibilityLabel={S.common.stillLoading}
    >
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-20 w-full rounded-control" />
      ))}
    </View>
  );
}
