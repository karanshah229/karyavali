import { Stack } from 'expo-router';
import {
  CircleAlert,
  Ellipsis,
  ListChecks,
  PartyPopper,
  SearchX,
  UserRound,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, SectionList, View } from 'react-native';

import {
  isWaitingForApproval,
  mayFinish,
  SAVED_FILTER_LIMIT,
  waitingApprover,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { HeaderIconButton } from '@/components/navigation/header-buttons';
import { formatToday, TabSubtitle } from '@/components/navigation/tab-subtitle';
import { GroupItem, groupPosition, type GroupPosition } from '@/components/row-group';
import { SearchFilterBar, searchFilterBarTestIDs, SFB } from '@/components/search-filter-bar';
import { ActionSheet } from '@/components/ui/action-sheet';
import { FAB_CLEARANCE } from '@/components/ui/fab';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  projectCardAsProject,
  useAllProjects,
  useMyTasks,
  useTasksWaitingForMe,
  usePinLookup,
  useProjectCards,
} from '@/data';
import { localNoonOfDay } from '@/data/dates';
import { moveSavedFilterDoc, useSavedFilters } from '@/data/saved-filters';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useSavedFilterManager } from '@/features/board/components/saved-filter-dialogs';
import { viewMenuSection } from '@/features/board/components/view-switcher';
import {
  myTasksSummary,
  myTasksToQuery,
  queryToMyTasks,
  sameQuery,
} from '@/features/board/domain/saved-filter-query';
import { BS } from '@/features/board/strings';
import {
  BKS,
  BulkBar,
  SelectButton,
  SelectionContext,
  selectionKey,
  useSelecting,
} from '@/features/bulk';
import { useCrossProjectSelection } from '@/features/bulk/hooks/use-cross-project-selection';
import { WelcomeCard } from '@/features/inbox/components/welcome-card';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { NewTaskFab } from '@/features/tasks/components/new-task-fab';
import { TASK_ROW_TEXT_INSET, TaskRow } from '@/features/tasks/components/task-row';
import { TaskRowsSkeleton } from '@/features/tasks/components/task-row-skeleton';
import { waitingWords } from '@/features/tasks/domain/approver';
import {
  countPicks,
  involvedPeople,
  NO_PICKS,
  pickChoices,
} from '@/features/tasks/domain/project-people';
import { columnOf, taskShortId } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import {
  usePeopleDirectory,
  type PeopleDirectory,
} from '@/features/tasks/hooks/use-people-directory';
import { taskHref } from '@/features/tasks/navigation';
import { newTaskHref } from '@/features/tasks/new-task';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRouter } from '@/hooks/use-router';
import { useStableCallback } from '@/hooks/use-stable-callback';
import { fmt, formatDate, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { MyTasksBoard } from '../components/my-tasks-board';
import { MyTasksCalendar, useChangeDue } from '../components/my-tasks-calendar';
import { MyTasksFilterSheet, MyTasksSortSheet, tableSortName } from '../components/my-tasks-sheets';
import { MyTasksTable } from '../components/my-tasks-table';
import {
  buildMyTasks,
  buildProjectColumns,
  DEFAULT_OPTIONS,
  flatMyTasks,
  matchesMyTasksSearch,
  myTasksEmptyState,
  toSections,
  type MyTasksItem,
  type MyTasksOptions,
  type MyTasksSection,
  type ProjectColumn,
} from '../domain/sections';
import { DEFAULT_TABLE_SORT, sortTable, type MyTableSort } from '../domain/table';
import {
  MY_TASKS_VIEWS,
  useMyTasksOptions,
  useMyTasksTable,
  useMyTasksView,
  useMyTasksViewChoice,
} from '../stores/my-tasks-options';
import { myTasksStrings as M } from '../strings';

/** A completed row stays in place this long so a mistaken tap can be undone (ux-spec 9.2). */
const LINGER_MS = 1500;

/** F-4c: today's date for the header, short and localised ("Sat, 12 Dec"). */
export function formatTodayShort(date: Date): string {
  return formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}

const NO_SECTIONS: readonly string[] = [];
const NO_COLUMNS: readonly ProjectColumn[] = [];
const NO_TASKS: readonly TaskDoc[] = [];
const NO_COLLAPSED: ReadonlySet<string> = new Set();

/**
 * T1 My Tasks: what needs me across projects ("Mine" = assigned to me, or unassigned and created by
 * me). Live data, no pull to refresh. Sections Pinned · Overdue · Today · Upcoming · No due date ·
 * Completed today. Or, from ⋯ "View", a Board with one column per project, a Table or a Calendar
 * (KD-68): the same tasks from the same two listeners.
 */
export function MyTasksScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const options = useMyTasksView(pid);
  const view = useMyTasksViewChoice(pid);
  const board = view === 'board';
  const table = view === 'table';
  const calendar = view === 'calendar';
  const tablePrefs = useMyTasksTable(pid);
  const setTableSort = (sort: MyTableSort) => {
    if (pid) useMyTasksOptions.getState().setTable(pid, { sort });
  };
  // KD-91: what waits for my approval is not assigned to me. Listened to only while it is shown.
  const approving = options.show === 'to_approve';
  const mine = useMyTasks();
  const waitingForMe = useTasksWaitingForMe(approving);
  const { data: memberProjects, loading: projectsLoading } = useAllProjects();
  const tasks = approving ? waitingForMe.data : mine.data;
  // Not "nothing waits" before the server has said so, or while a task's project is unknown.
  const loading = approving
    ? waitingForMe.loading || !!waitingForMe.unconfirmed || projectsLoading
    : mine.loading;
  const { data: cards, loading: cardsLoading } = useProjectCards();
  // M2: tasks assigned to me in other people's projects come with their project cards (E13).
  const memberProjectIds = React.useMemo(
    () => new Set(memberProjects.map((p) => p.id)),
    [memberProjects],
  );
  const projects = React.useMemo(
    () => [
      ...memberProjects,
      ...cards.filter((c) => !memberProjectIds.has(c.id)).map((c) => projectCardAsProject(c)),
    ],
    [memberProjects, cards, memberProjectIds],
  );
  const taskOnlyProjects = React.useMemo(
    () => new Set(projects.filter((p) => !memberProjectIds.has(p.id)).map((p) => p.id)),
    [projects, memberProjectIds],
  );
  const completion = useTaskCompletion();
  const [waitingExpanded, setWaitingExpanded] = React.useState(false);
  const { tasks: pinned } = usePinLookup();
  const setOptions = (patch: Partial<MyTasksOptions>) => {
    if (pid) useMyTasksOptions.getState().set(pid, patch);
  };
  const resetOptions = () => {
    if (pid) useMyTasksOptions.getState().reset(pid);
  };
  // Assignees on rows; creators and picked people in the filter (KD-90).
  const directory = usePeopleDirectory([
    ...new Set([...tasks.flatMap(involvedPeople), ...options.personIds].filter(Boolean)),
  ]);
  const collapsedKeys = useMyTasksOptions((s) => s.collapsed[pid ?? '']) ?? NO_SECTIONS;
  const collapsed = React.useMemo(() => new Set(collapsedKeys), [collapsedKeys]);
  // F-4b/F-4c: search · filter · sort bar (ux-spec 9.9).
  const [search, setSearch] = React.useState('');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [sortOpen, setSortOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  // Calendar: "+" uses the selected day, as in a project.
  const [calendarDay, setCalendarDay] = React.useState<string | null>(null);
  // Saved filters of My Tasks (12.14, D12/D13): at the top of the Filter sheet.
  const me = pid;
  const saved = useSavedFilters('my_tasks');
  const currentQuery = React.useMemo(() => myTasksToQuery(options, me ?? ''), [options, me]);
  const savedManager = useSavedFilterManager({
    scope: 'my_tasks',
    projectId: null,
    all: saved.all,
    currentQuery,
  });
  const activeSaved = saved.place.find((f) => sameQuery(f.query, currentQuery)) ?? null;
  const [completedExpanded, setCompletedExpanded] = React.useState(false);
  const [lingering, setLingering] = React.useState<ReadonlySet<string>>(new Set());

  const projectsById = React.useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  // Tasks of archived projects never show here (owner decision, M1).
  const archivedProjects = React.useMemo(
    () => new Set(projects.filter((p) => p.archived).map((p) => p.id)),
    [projects],
  );
  const visibleTasks = React.useMemo(
    () =>
      tasks.filter((t) => {
        if (archivedProjects.has(t.projectId)) return false;
        if (!approving || lingering.has(t.id)) return true;
        const project = projectsById.get(t.projectId);
        return !!project && waitingApprover(t, project) === pid;
      }),
    [tasks, archivedProjects, approving, lingering, projectsById, pid],
  );
  const searching = search.trim().length > 0;
  // F-4c: search by title and task id ("ME-12").
  const searchedTasks = React.useMemo(
    () =>
      search.trim()
        ? visibleTasks.filter((t) =>
            matchesMyTasksSearch(t, taskShortId(t, projectsById.get(t.projectId)), search),
          )
        : visibleTasks,
    [visibleTasks, projectsById, search],
  );
  const projectNames = React.useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p.name])),
    [projects],
  );
  const nowMs = useNow();
  const waitsForApprover = React.useCallback(
    (t: TaskDoc) => {
      const project = projectsById.get(t.projectId);
      return isWaitingForApproval(t, project) && !mayFinish(t, project, pid ?? '');
    },
    [projectsById, pid],
  );
  const items = React.useMemo(
    () =>
      buildMyTasks({
        tasks: searchedTasks,
        pid,
        projectNames,
        pinned,
        nowMs,
        options,
        lingering,
        waitsForApprover,
        searching,
        completedExpanded,
        waitingExpanded,
        taskOnlyProjects,
        // While searching, sections with matches open; the stored collapsed state is kept.
        collapsed: searching ? NO_COLLAPSED : collapsed,
      }),
    // nowMs refreshes with every data change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      searchedTasks,
      waitsForApprover,
      pid,
      projectNames,
      pinned,
      options,
      lingering,
      completedExpanded,
      waitingExpanded,
      taskOnlyProjects,
      collapsed,
      searching,
    ],
  );
  const columns = React.useMemo(
    () =>
      board
        ? buildProjectColumns({
            tasks: searchedTasks,
            pid,
            projectNames,
            pinned,
            nowMs,
            options,
            lingering,
            waitsForApprover,
            searching,
          })
        : NO_COLUMNS,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      board,
      searchedTasks,
      pid,
      projectNames,
      pinned,
      options,
      lingering,
      waitsForApprover,
      searching,
    ],
  );
  const boardTasks = React.useMemo(() => columns.flatMap((c) => c.tasks), [columns]);
  // Table and Calendar: the tasks of the List in one row, each view with its own order.
  const flat = table || calendar;
  const flatTasks = React.useMemo(
    () =>
      flat
        ? flatMyTasks({
            tasks: searchedTasks,
            pid,
            projectNames,
            pinned,
            nowMs,
            options,
            lingering,
            waitsForApprover,
            searching,
          })
        : NO_TASKS,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      flat,
      searchedTasks,
      pid,
      projectNames,
      pinned,
      options,
      lingering,
      waitsForApprover,
      searching,
    ],
  );
  const tableTasks = React.useMemo(
    () => (table ? sortTable(flatTasks, tablePrefs.sort, projectNames) : NO_TASKS),
    [table, flatTasks, tablePrefs.sort, projectNames],
  );
  // The other views name the projects: not a moment without names while those are still being read.
  const namesLoading =
    (projectsLoading || cardsLoading) &&
    [...boardTasks, ...flatTasks].some((t) => !projectsById.has(t.projectId));
  // KD-48 selecting: folded sections count as shown, like the number in the Filter sheet.
  const isTaskItem = (i: MyTasksItem) => (i.type === 'task' ? [i.task] : []);
  const rowTasks = React.useMemo(() => items.flatMap(isTaskItem), [items]);
  const listTasks = React.useMemo(
    () =>
      buildMyTasks({
        tasks: searchedTasks,
        pid,
        projectNames,
        pinned,
        nowMs,
        options,
        waitsForApprover,
        searching,
        completedExpanded,
        waitingExpanded: true,
      }).flatMap(isTaskItem),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      searchedTasks,
      searching,
      waitsForApprover,
      pid,
      projectNames,
      pinned,
      options,
      completedExpanded,
    ],
  );
  const shownTasks = board ? boardTasks : table ? tableTasks : calendar ? flatTasks : listTasks;
  // KD-90: the filter offers the projects and people of what Show and Completion let through.
  const choices = React.useMemo(
    () =>
      pickChoices(
        buildMyTasks({
          tasks: visibleTasks,
          pid,
          projectNames,
          pinned,
          nowMs,
          options: { ...options, ...NO_PICKS },
          waitsForApprover,
          completedExpanded: true,
          waitingExpanded: true,
          searching: true,
        }).flatMap(isTaskItem),
        options,
        involvedPeople,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleTasks, waitsForApprover, pid, projectNames, pinned, options],
  );
  const changeDue = useChangeDue();
  const bulk = useCrossProjectSelection({
    shown: shownTasks,
    rows: view === 'list' ? rowTasks : shownTasks,
    tasks: visibleTasks,
    fromCache: !!(approving ? waitingForMe : mine).fromCache,
    projectsById,
    taskOnly: taskOnlyProjects,
    completion,
    onChangeDue: calendar ? changeDue.open : undefined,
  });
  const { selection } = bulk;
  // KD-91: someone who gave every task away can still have some to approve: the filter stays.
  const mayApprove = memberProjects.some((p) => !p.archived && p.memberIds.length > 1);
  const openMenu = React.useEffectEvent(bulk.openMenu);
  const empty = loading ? null : myTasksEmptyState(visibleTasks, items, options, searching);
  // Open tasks on screen, collapsed sections included (Filter sheet footer).
  const openCount = items.reduce(
    (n, i) => (i.type === 'header' || i.type === 'waiting' ? n + i.count : n),
    0,
  );
  const pickCount = countPicks(options);
  const filterCount =
    (options.show !== 'mine' ? 1 : 0) + (options.showCompleted ? 1 : 0) + pickCount;
  const sortParts = (
    [
      options.sort !== DEFAULT_OPTIONS.sort ? M.options.priority : null,
      view === 'list' && options.group !== DEFAULT_OPTIONS.group ? M.options.byProject : null,
    ] as (string | null)[]
  ).filter((x): x is string => !!x);
  const { sort: tableSort } = tablePrefs;
  const activeSort = !table
    ? sortParts.join(' · ')
    : tableSort.sort === DEFAULT_TABLE_SORT.sort &&
        tableSort.direction === DEFAULT_TABLE_SORT.direction
      ? ''
      : tableSortName(tableSort.sort);
  const canSaveFilter =
    !sameQuery(currentQuery, myTasksToQuery(DEFAULT_OPTIONS, me ?? '')) &&
    !activeSaved &&
    saved.place.length < SAVED_FILTER_LIMIT;

  const open = React.useCallback(
    (task: TaskDoc) => router.push(taskHref(task.projectId, task.id) as never),
    [router],
  );

  const toggle = React.useCallback(
    (task: TaskDoc) => {
      const project = projectsById.get(task.projectId);
      if (!project) return;
      const completing = task.statusCategory !== 'done';
      const linger = () => {
        setLingering((ids) => new Set(ids).add(task.id));
        setTimeout(
          () =>
            setLingering((ids) => {
              const next = new Set(ids);
              next.delete(task.id);
              return next;
            }),
          LINGER_MS,
        );
      };
      completion.toggle(project, task, {
        onlyOwnCompletion: taskOnlyProjects.has(project.id),
        onDone: (moved) => {
          if (!moved) return;
          AccessibilityInfo.announceForAccessibility(
            completing ? M.completedAnnouncement : M.reopenedAnnouncement,
          );
          if (completing) linger();
        },
      });
    },
    [projectsById, completion, taskOnlyProjects],
  );

  // Stable, so opening a sheet does not draw every card again.
  const openCardMenu = useStableCallback(bulk.openMenu);
  const toggleCard = useStableCallback(toggle);
  // While selecting, a tap anywhere on a Table row ticks it; nothing opens.
  const openRow = useStableCallback((task: TaskDoc, range?: boolean) =>
    selection.active ? selection.toggle(selectionKey(task), range) : open(task),
  );
  const holdRow = useStableCallback((task: TaskDoc, kind: 'select' | 'menu') =>
    kind === 'menu' && !selection.active
      ? bulk.openMenu(task)
      : selection.start(selectionKey(task)),
  );
  const addTaskIn = useStableCallback((projectId: string) =>
    router.push(newTaskHref({ projectId })),
  );

  const renderItem = React.useCallback(
    ({ item, group, position, first }: RenderArgs) => (
      <Item
        item={item}
        group={group}
        position={position}
        first={first}
        projectsById={projectsById}
        pinned={pinned}
        lingering={lingering}
        nowMs={nowMs}
        onOpen={open}
        onToggle={toggle}
        onMenu={openMenu}
        onToggleCompleted={() => setCompletedExpanded((v) => !v)}
        onToggleWaiting={() => setWaitingExpanded((v) => !v)}
        onToggleSection={(key) => {
          if (pid) useMyTasksOptions.getState().toggleSection(pid, key);
        }}
        directory={directory}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectsById, pinned, lingering, open, toggle, directory, pid],
  );

  const nothing =
    empty === 'allDone' ||
    empty === 'noneCreated' ||
    empty === 'noneFromOthers' ||
    empty === 'noneToApprove' ? (
      <EmptyState
        icon={PartyPopper}
        title={emptyText(empty).title}
        body={emptyText(empty).body}
        testID={TestIds.myTasksList.emptyAllDone}
      />
    ) : empty === 'noneFiltered' ? (
      <EmptyState
        icon={SearchX}
        title={BS.noResults.title}
        body={BS.noResults.body}
        testID={TestIds.myTasksList.noneFiltered}
        action={{
          label: BS.noResults.action,
          testID: TestIds.myTasksList.clearFilters,
          onPress: () => {
            setSearch('');
            setOptions({
              ...NO_PICKS,
              show: DEFAULT_OPTIONS.show,
              showCompleted: DEFAULT_OPTIONS.showCompleted,
            });
          },
        }}
      />
    ) : empty === 'noMatch' ? (
      <EmptyState
        icon={SearchX}
        title={M.noMatchTitle}
        body={M.noMatchBody}
        testID={TestIds.myTasksList.noMatch}
        action={{ label: SFB.clearSearch, onPress: () => setSearch('') }}
      />
    ) : null;
  const filtered = searching || options.show !== 'mine' || pickCount > 0;
  return (
    <SelectionContext.Provider value={selection}>
      <View testID={TestIds.myTasks.screen} className="flex-1 bg-background">
        {/* F-4c: "My Tasks" left (the stack title), today's date right; no settings button (D3). */}
        <Stack.Screen
          options={{
            headerRight: () => (
              <View className="shrink flex-row items-center">
                <Text
                  testID={TestIds.myTasksList.date}
                  variant="subhead"
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.5}
                  accessibilityLabel={formatToday(new Date(nowMs))}
                  className="shrink px-2 text-muted-foreground"
                >
                  {formatTodayShort(new Date(nowMs))}
                </Text>
                {/* KD-68: the views. Off while selecting, as in a project. */}
                <HeaderIconButton
                  icon={Ellipsis}
                  testID={TestIds.myTasksList.moreButton}
                  onPress={() => setMenuOpen(true)}
                  disabled={selection.active}
                  label={BS.more}
                />
              </View>
            ),
          }}
        />
        {/* Offline line only. */}
        <TabSubtitle />

        {selection.active ? (
          <BulkBar
            {...bulk.bar}
            className="mx-gutter mb-stack"
            filter={filtered ? { shown: shownTasks.length, total: visibleTasks.length } : null}
          />
        ) : (empty === 'firstRun' && !mayApprove) || loading ? null : (
          <SearchFilterBar
            className="mx-gutter mb-stack"
            search={search}
            onSearchChange={setSearch}
            placeholder={M.searchPlaceholder}
            searchLabel={M.searchLabel}
            testIDs={searchFilterBarTestIDs('my-tasks')}
            onFilterPress={() => setFilterOpen(true)}
            filterCount={filterCount}
            activeSavedFilter={activeSaved?.name ?? null}
            // Calendar has no sort and no selecting, as in a project.
            onSortPress={calendar ? undefined : () => setSortOpen(true)}
            activeSort={activeSort || null}
            trailing={
              shownTasks.length > 0 && !calendar ? (
                <SelectButton place="my-tasks" onPress={() => selection.start()} />
              ) : null
            }
          />
        )}
        {/* M2b: one-time card for a dormant person's first sign-in (12.13). */}
        <WelcomeCard />
        {loading || namesLoading ? (
          <View testID={TestIds.myTasksList.skeleton}>
            <TaskRowsSkeleton count={4} />
          </View>
        ) : columns.length > 0 ? (
          // Also with only completed tasks (Completion "All"): the Board has no folded sections.
          <MyTasksBoard
            columns={columns}
            projectsById={projectsById}
            taskOnly={taskOnlyProjects}
            pinned={pinned}
            directory={directory}
            nowMs={nowMs}
            onOpen={open}
            onToggle={toggleCard}
            onMenu={openCardMenu}
            onAddTask={addTaskIn}
          />
        ) : tableTasks.length > 0 ? (
          <MyTasksTable
            tasks={tableTasks}
            allTasks={visibleTasks}
            projectsById={projectsById}
            taskOnly={taskOnlyProjects}
            directory={directory}
            completion={completion}
            pid={pid}
            nowMs={nowMs}
            columns={tablePrefs.columns}
            sort={tableSort}
            onSort={setTableSort}
            onColumns={(next) => {
              if (pid) useMyTasksOptions.getState().setTable(pid, { columns: next });
            }}
            onOpen={openRow}
            onHold={holdRow}
            onComplete={toggleCard}
          />
        ) : calendar && empty !== 'firstRun' ? (
          <MyTasksCalendar
            tasks={flatTasks}
            projectsById={projectsById}
            taskOnly={taskOnlyProjects}
            pinned={pinned}
            directory={directory}
            pid={pid}
            nowMs={nowMs}
            // The month stays where it is when a search or filter leaves nothing.
            noResults={flatTasks.length > 0 ? null : nothing}
            onOpen={open}
            onMenu={openCardMenu}
            onAddTask={(day) => router.push(newTaskHref(dueOn(day)))}
            onSelectDay={setCalendarDay}
          />
        ) : empty === 'firstRun' ? (
          <EmptyState
            icon={ListChecks}
            title={M.firstRunTitle}
            body={M.firstRunBody}
            titleTestID={TestIds.myTasks.emptyTitle}
            action={{
              label: M.firstRunButton,
              testID: TestIds.myTasksList.addFirstTask,
              onPress: () => router.push(newTaskHref()),
            }}
          />
        ) : nothing ? (
          <View className="flex-1">
            {nothing}
            {items.length > 0 && view === 'list' ? (
              <List items={items} renderItem={renderItem} />
            ) : null}
          </View>
        ) : (
          <List items={items} renderItem={renderItem} />
        )}

        <MyTasksFilterSheet
          open={filterOpen}
          onClose={() => setFilterOpen(false)}
          options={options}
          onChange={setOptions}
          onReset={resetOptions}
          picks={{ choices, projectsById, directory, me }}
          count={openCount}
          saved={{
            items: saved.place,
            activeId: activeSaved?.id ?? null,
            onApply: (id) => {
              const f = saved.place.find((x) => x.id === id);
              if (f) setOptions(queryToMyTasks(f.query));
            },
            // F-5e: tapping the selected one clears it (back to the default view).
            onClear: resetOptions,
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
            const name = myTasksSummary(options, M.options, {
              project: (id) => projectsById.get(id)?.name ?? null,
              person: (id) => directory.person(id).name,
            });
            runAfterSheetsClose(() => savedManager.openSave(name));
          }}
        />
        <MyTasksSortSheet
          open={sortOpen}
          onClose={() => setSortOpen(false)}
          options={options}
          onChange={setOptions}
          grouping={view === 'list'}
          table={table ? { sort: tableSort, onChange: setTableSort } : null}
        />
        <ActionSheet
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          title={M.title}
          testID={TestIds.myTasksList.menu}
          sections={[
            viewMenuSection(
              view,
              (v) => {
                selection.stop();
                if (pid) useMyTasksOptions.getState().setView(pid, v);
              },
              MY_TASKS_VIEWS,
            ),
          ]}
        />
        {savedManager.element}
        {selection.active ? null : (
          <NewTaskFab
            testID={TestIds.myTasksList.fab}
            context={calendar && calendarDay ? dueOn(calendarDay) : undefined}
          />
        )}
        {calendar ? changeDue.element : null}
        {bulk.element}
        {completion.element}
      </View>
    </SelectionContext.Provider>
  );
}

/** New task on a day of the Calendar, in Personal like every "+" here. */
const dueOn = (day: string) => ({ dueMs: localNoonOfDay(day) ?? undefined });

/** Where an item sits: its rounded-group position (task rows) and whether it is the first header. */
type RenderArgs = {
  item: MyTasksItem;
  /** The rows of its section. */
  group: readonly MyTasksItem[];
  position?: GroupPosition;
  first?: boolean;
};

function emptyText(state: 'allDone' | 'noneCreated' | 'noneFromOthers' | 'noneToApprove') {
  if (state === 'noneCreated') return { title: M.options.created, body: M.noneCreated };
  if (state === 'noneFromOthers') return { title: M.options.notCreated, body: M.noneFromOthers };
  if (state === 'noneToApprove') return { title: M.options.toApprove, body: M.noneToApprove };
  return { title: M.allDoneTitle, body: M.allDoneBody };
}

const isTask = (i: MyTasksItem | undefined) => i?.type === 'task';

function List({
  items,
  renderItem,
}: {
  items: MyTasksItem[];
  renderItem: (args: RenderArgs) => React.ReactElement;
}) {
  const sections = React.useMemo(() => toSections(items), [items]);
  const firstKey = sections[0]?.key;
  const refreshControl = usePullToRefresh();
  return (
    <SectionList<MyTasksItem, MyTasksSection>
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      testID={TestIds.myTasksList.list}
      sections={sections}
      keyExtractor={(item) => item.key}
      // Rows between two day labels (Upcoming) form one group; the label sits between groups.
      renderItem={({ item, index, section }) =>
        renderItem({
          item,
          group: section.data,
          position: groupPosition(isTask(section.data[index - 1]), isTask(section.data[index + 1])),
          first: index === 0,
        })
      }
      renderSectionHeader={({ section }) =>
        renderItem({ item: section.header, group: section.data, first: section.key === firstKey })
      }
      // Sticky headers bound to their own section (Android defaults to off).
      stickySectionHeadersEnabled
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: FAB_CLEARANCE }}
    />
  );
}

type ItemProps = {
  item: MyTasksItem;
  group: readonly MyTasksItem[];
  /** Task rows: place in their rounded group. */
  position?: GroupPosition;
  /** Headers: the first one under the toolbar; day labels: the first item of the section. */
  first?: boolean;
  projectsById: Map<string, ProjectDoc>;
  pinned: ReadonlySet<string>;
  lingering: ReadonlySet<string>;
  nowMs: number;
  onOpen(task: TaskDoc): void;
  onToggle(task: TaskDoc): void;
  onMenu(task: TaskDoc): void;
  onToggleCompleted(): void;
  onToggleWaiting(): void;
  /** F-4a: fold or unfold Overdue / No due date. */
  onToggleSection(key: string): void;
  directory: PeopleDirectory;
};

function Item({
  item,
  group,
  position = 'only',
  first,
  projectsById,
  pinned,
  lingering,
  nowMs,
  onOpen,
  onToggle,
  onMenu,
  onToggleCompleted,
  onToggleWaiting,
  onToggleSection,
  directory,
}: ItemProps) {
  const { selecting, selection } = useSelecting();
  const selectAll = (title: string, key: string) => {
    const keys = group.flatMap((i) => (i.type === 'task' ? [selectionKey(i.task)] : []));
    return selecting && keys.length > 0
      ? {
          label: BKS.selectAll,
          accessibilityLabel: fmt(BKS.selectAllIn, { group: title }),
          testID: TestIds.bulk.selectAllIn(key),
          onPress: () => selection?.add(keys),
        }
      : null;
  };
  if (item.type === 'header') {
    // F-4a: Overdue and No due date fold (tap the header); the count stays in the header.
    const overdue = item.tone === 'overdue';
    const key = item.key.slice(2);
    const label = plural(
      item.count,
      { one: M.sectionLabelOne, other: M.sectionLabel },
      { title: item.title },
    );
    const expanded = item.expanded !== false;
    return (
      <GroupHeader
        testID={TestIds.myTasksList.section(key)}
        title={item.title}
        count={item.count}
        first={first}
        tone={overdue ? 'destructive' : 'default'}
        icon={overdue ? CircleAlert : item.taskOnly ? UserRound : undefined}
        accessibilityLabel={label}
        action={selectAll(item.title, key)}
        {...(item.collapsible
          ? {
              expanded,
              onToggle: () => onToggleSection(key),
              accessibilityHint: expanded ? M.sectionCollapseHint : M.sectionExpandHint,
            }
          : {})}
      />
    );
  }
  if (item.type === 'day') {
    // Upcoming: a day label between two groups of rows, in line with the header text.
    return (
      <Text
        variant="footnote"
        className={cn(
          'mx-gutter px-gutter pb-stack font-semibold text-muted-foreground',
          first ? 'pt-0' : 'pt-4',
        )}
        role="heading"
      >
        {item.label}
      </Text>
    );
  }
  if (item.type === 'waiting' || item.type === 'completed') {
    const title =
      item.type === 'waiting' ? M.waiting : item.expanded ? M.completedTitle : M.completedToday;
    return (
      <GroupHeader
        testID={TestIds.myTasksList.section(item.type)}
        title={title}
        count={item.count}
        first={first}
        expanded={item.expanded}
        action={selectAll(title, item.type)}
        onToggle={item.type === 'waiting' ? onToggleWaiting : onToggleCompleted}
        accessibilityLabel={plural(
          item.count,
          { one: M.sectionLabelOne, other: M.sectionLabel },
          { title },
        )}
        accessibilityHint={item.expanded ? M.sectionCollapseHint : M.sectionExpandHint}
      />
    );
  }
  const { task } = item;
  const project = projectsById.get(task.projectId) ?? null;
  const tags = (task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);
  return (
    <GroupItem position={position} inset={TASK_ROW_TEXT_INSET}>
      <TaskRow
        testID={TestIds.myTasksList.row(task.id)}
        circleTestID={TestIds.taskRow.circle(task.id)}
        task={task}
        shortId={taskShortId(task, project)}
        projectName={project?.name ?? null}
        statusName={columnOf(project, task.columnId)?.name ?? null}
        tags={tags}
        pinned={pinned.has(`${task.projectId}/${task.id}`)}
        waiting={waitingWords(task, project)}
        checked={lingering.has(task.id) ? true : undefined}
        nowMs={nowMs}
        onOpen={onOpen}
        onToggle={onToggle}
        onMenu={onMenu}
        assignees={task.assigneeIds.map((id) => directory.person(id))}
      />
    </GroupItem>
  );
}
