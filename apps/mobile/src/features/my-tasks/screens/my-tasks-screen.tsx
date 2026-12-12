import { Stack, useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ListChecks,
  PartyPopper,
  SearchX,
  UserRound,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, SectionList, View } from 'react-native';

import { SAVED_FILTER_LIMIT } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { formatToday, TabSubtitle } from '@/components/navigation/tab-subtitle';
import { SearchFilterBar, searchFilterBarTestIDs, SFB } from '@/components/search-filter-bar';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  projectCardAsProject,
  useAllProjects,
  useMyTasks,
  usePinLookup,
  useProjectCards,
} from '@/data';
import { moveSavedFilterDoc, useSavedFilters } from '@/data/saved-filters';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useSavedFilterManager } from '@/features/board/components/saved-filter-dialogs';
import {
  myTasksSummary,
  myTasksToQuery,
  queryToMyTasks,
  sameQuery,
} from '@/features/board/domain/saved-filter-query';
import { WelcomeCard } from '@/features/inbox/components/welcome-card';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { NewTaskFab } from '@/features/tasks/components/new-task-fab';
import { TaskRow } from '@/features/tasks/components/task-row';
import { columnOf, taskShortId } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import {
  usePeopleDirectory,
  type PeopleDirectory,
} from '@/features/tasks/hooks/use-people-directory';
import { taskHref } from '@/features/tasks/navigation';
import { newTaskHref } from '@/features/tasks/new-task';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { MyTasksFilterSheet, MyTasksSortSheet } from '../components/my-tasks-sheets';
import {
  buildMyTasks,
  DEFAULT_OPTIONS,
  matchesMyTasksSearch,
  myTasksEmptyState,
  toSections,
  type MyTasksItem,
  type MyTasksSection,
} from '../domain/sections';
import { useMyTasksOptions } from '../stores/my-tasks-options';
import { myTasksStrings as M } from '../strings';

/** A completed row stays in place this long so a mistaken tap can be undone (ux-spec 9.2). */
const LINGER_MS = 1500;

/** F-4c: today's date for the header, short and localised ("Sat, 12 Dec"). */
export function formatTodayShort(date: Date): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

const NO_SECTIONS: readonly string[] = [];
const NO_COLLAPSED: ReadonlySet<string> = new Set();

/**
 * T1 My Tasks: what needs me across projects ("Mine" = assigned to me, or unassigned and created by
 * me). Live data, no pull to refresh. Sections Pinned · Overdue · Today · Upcoming · No due date ·
 * Completed today.
 */
export function MyTasksScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const { data: tasks, loading } = useMyTasks();
  const { data: memberProjects } = useAllProjects();
  const { data: cards } = useProjectCards();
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
  const directory = usePeopleDirectory([...new Set(tasks.flatMap((t) => t.assigneeIds))]);
  const [waitingExpanded, setWaitingExpanded] = React.useState(false);
  const { tasks: pinned } = usePinLookup();
  const options = useMyTasksOptions();
  const collapsedKeys = options.collapsed[pid ?? ''] ?? NO_SECTIONS;
  const collapsed = React.useMemo(() => new Set(collapsedKeys), [collapsedKeys]);
  // F-4b/F-4c: search · filter · sort bar (ux-spec 9.9).
  const [search, setSearch] = React.useState('');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [sortOpen, setSortOpen] = React.useState(false);
  // Saved filters of My Tasks (12.14, D12/D13): at the top of the Filter sheet.
  const me = pid;
  const saved = useSavedFilters('my_tasks');
  const currentQuery = React.useMemo(
    () =>
      myTasksToQuery(
        {
          show: options.show,
          group: options.group,
          sort: options.sort,
          showCompleted: options.showCompleted,
        },
        me ?? '',
      ),
    [options.show, options.group, options.sort, options.showCompleted, me],
  );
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
    () => tasks.filter((t) => !archivedProjects.has(t.projectId)),
    [tasks, archivedProjects],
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
  const empty = loading ? null : myTasksEmptyState(visibleTasks, items, options, searching);
  // Open tasks on screen, collapsed sections included (Filter sheet footer).
  const openCount = items.reduce(
    (n, i) => (i.type === 'header' || i.type === 'waiting' ? n + i.count : n),
    0,
  );
  const filterCount = (options.show !== 'mine' ? 1 : 0) + (options.showCompleted ? 1 : 0);
  const sortParts = (
    [
      options.sort !== DEFAULT_OPTIONS.sort ? M.options.priority : null,
      options.group !== DEFAULT_OPTIONS.group ? M.options.byProject : null,
    ] as (string | null)[]
  ).filter((x): x is string => !!x);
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
      completion.toggle(project, task, { onlyOwnCompletion: taskOnlyProjects.has(project.id) });
      AccessibilityInfo.announceForAccessibility(
        completing ? M.completedAnnouncement : M.reopenedAnnouncement,
      );
      if (completing) {
        setLingering((s) => new Set(s).add(task.id));
        setTimeout(
          () =>
            setLingering((s) => {
              const next = new Set(s);
              next.delete(task.id);
              return next;
            }),
          LINGER_MS,
        );
      }
    },
    [projectsById, completion, taskOnlyProjects],
  );

  const renderItem = React.useCallback(
    ({ item }: { item: MyTasksItem }) => (
      <Item
        item={item}
        projectsById={projectsById}
        pinned={pinned}
        lingering={lingering}
        nowMs={nowMs}
        onOpen={open}
        onToggle={toggle}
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

  return (
    <View testID={TestIds.myTasks.screen} className="flex-1 bg-background">
      {/* F-4c: "My Tasks" left (the stack title), today's date right; no settings button (D3). */}
      <Stack.Screen
        options={{
          headerRight: () => (
            <Text
              testID={TestIds.myTasksList.date}
              variant="subhead"
              numberOfLines={1}
              maxFontSizeMultiplier={1.5}
              accessibilityLabel={formatToday(new Date(nowMs))}
              className="px-2 text-muted-foreground"
            >
              {formatTodayShort(new Date(nowMs))}
            </Text>
          ),
        }}
      />
      {/* Offline line only. */}
      <TabSubtitle />

      {empty === 'firstRun' || (loading && tasks.length === 0) ? null : (
        <SearchFilterBar
          className="mx-4 mb-2"
          search={search}
          onSearchChange={setSearch}
          placeholder={M.searchPlaceholder}
          searchLabel={M.searchLabel}
          testIDs={searchFilterBarTestIDs('my-tasks')}
          onFilterPress={() => setFilterOpen(true)}
          filterCount={filterCount}
          activeSavedFilter={activeSaved?.name ?? null}
          onSortPress={() => setSortOpen(true)}
          activeSort={sortParts.length ? sortParts.join(' · ') : null}
        />
      )}
      {/* M2b: one-time card for a dormant person's first sign-in (12.13). */}
      <WelcomeCard />
      {loading && tasks.length === 0 ? (
        <View testID={TestIds.myTasksList.skeleton} className="gap-3 p-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </View>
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
      ) : empty === 'allDone' || empty === 'noneCreated' ? (
        <View className="flex-1">
          <EmptyState
            icon={PartyPopper}
            title={empty === 'allDone' ? M.allDoneTitle : M.options.created}
            body={empty === 'allDone' ? M.allDoneBody : M.noneCreated}
            testID={TestIds.myTasksList.emptyAllDone}
          />
          {items.length > 0 ? <List items={items} renderItem={renderItem} /> : null}
        </View>
      ) : empty === 'noMatch' ? (
        <View className="flex-1">
          <EmptyState
            icon={SearchX}
            title={M.noMatchTitle}
            body={M.noMatchBody}
            testID={TestIds.myTasksList.noMatch}
            action={{ label: SFB.clearSearch, onPress: () => setSearch('') }}
          />
          {items.length > 0 ? <List items={items} renderItem={renderItem} /> : null}
        </View>
      ) : (
        <List items={items} renderItem={renderItem} />
      )}

      <MyTasksFilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        options={options}
        onChange={options.set}
        onReset={options.reset}
        count={openCount}
        saved={{
          items: saved.place,
          activeId: activeSaved?.id ?? null,
          onApply: (id) => {
            const f = saved.place.find((x) => x.id === id);
            if (f) options.set(queryToMyTasks(f.query));
          },
          // F-5e: tapping the selected one clears it (back to the default view).
          onClear: () => options.reset(),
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
          runAfterSheetsClose(() => savedManager.openSave(myTasksSummary(options, M.options)));
        }}
      />
      <MyTasksSortSheet
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        options={options}
        onChange={options.set}
      />
      {savedManager.element}
      <NewTaskFab testID={TestIds.myTasksList.fab} />
      {completion.element}
    </View>
  );
}

function List({
  items,
  renderItem,
}: {
  items: MyTasksItem[];
  renderItem: ({ item }: { item: MyTasksItem }) => React.ReactElement;
}) {
  const sections = React.useMemo(() => toSections(items), [items]);
  return (
    <SectionList<MyTasksItem, MyTasksSection>
      testID={TestIds.myTasksList.list}
      sections={sections}
      keyExtractor={(item) => item.key}
      renderItem={renderItem}
      renderSectionHeader={({ section }) => renderItem({ item: section.header })}
      // Sticky headers bound to their own section (Android defaults to off).
      stickySectionHeadersEnabled
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: 96 }}
    />
  );
}

type ItemProps = {
  item: MyTasksItem;
  projectsById: Map<string, ProjectDoc>;
  pinned: ReadonlySet<string>;
  lingering: ReadonlySet<string>;
  nowMs: number;
  onOpen(task: TaskDoc): void;
  onToggle(task: TaskDoc): void;
  onToggleCompleted(): void;
  onToggleWaiting(): void;
  /** F-4a: fold or unfold Overdue / No due date. */
  onToggleSection(key: string): void;
  directory: PeopleDirectory;
};

function Item({
  item,
  projectsById,
  pinned,
  lingering,
  nowMs,
  onOpen,
  onToggle,
  onToggleCompleted,
  onToggleWaiting,
  onToggleSection,
  directory,
}: ItemProps) {
  if (item.type === 'header' && item.collapsible) {
    // F-4a: tap the header to fold the section; the count stays in the header.
    const overdue = item.tone === 'overdue';
    const expanded = item.expanded !== false;
    const key = item.key.slice(2);
    return (
      <Pressable
        testID={TestIds.myTasksList.section(key)}
        onPress={() => onToggleSection(key)}
        className="mt-1 min-h-12 flex-row items-center gap-1.5 bg-background px-4 pb-1 pt-3 active:bg-accent"
        role="button"
        accessibilityState={{ expanded }}
        accessibilityHint={expanded ? M.sectionCollapseHint : M.sectionExpandHint}
        accessibilityLabel={
          item.count === 1
            ? fmt(M.sectionLabelOne, { title: item.title })
            : fmt(M.sectionLabel, { title: item.title, n: item.count })
        }
      >
        <Icon
          as={expanded ? ChevronDown : ChevronRight}
          size={16}
          scaleWithText
          className={overdue ? 'text-destructive' : 'text-muted-foreground'}
        />
        {overdue ? <Icon as={CircleAlert} size={14} className="text-destructive" /> : null}
        <Text variant="section" className={cn('flex-1', overdue && 'text-destructive')}>
          {fmt(M.sectionHeader, { title: item.title, n: item.count })}
        </Text>
      </Pressable>
    );
  }
  if (item.type === 'header') {
    const overdue = item.tone === 'overdue';
    return (
      <View
        testID={TestIds.myTasksList.section(item.key.slice(2))}
        className="flex-row items-center gap-1.5 bg-background px-4 pb-1 pt-4"
        accessible
        role="heading"
        accessibilityLabel={
          item.count === 1
            ? fmt(M.sectionLabelOne, { title: item.title })
            : fmt(M.sectionLabel, { title: item.title, n: item.count })
        }
      >
        {overdue ? <Icon as={CircleAlert} size={14} className="text-destructive" /> : null}
        {item.taskOnly ? (
          <Icon as={UserRound} size={14} scaleWithText className="text-muted-foreground" />
        ) : null}
        <Text variant="section" className={cn(overdue && 'text-destructive')}>
          {fmt(M.sectionHeader, { title: item.title, n: item.count })}
        </Text>
      </View>
    );
  }
  if (item.type === 'day') {
    return (
      <Text
        variant="footnote"
        className="bg-background px-4 pb-1 pt-2 font-semibold text-muted-foreground"
        role="heading"
      >
        {item.label}
      </Text>
    );
  }
  if (item.type === 'waiting') {
    return (
      <Pressable
        testID={TestIds.myTasksList.section('waiting')}
        onPress={onToggleWaiting}
        className="mt-4 min-h-12 flex-row items-center gap-2 bg-background px-4 active:bg-accent"
        accessibilityRole="button"
        accessibilityState={{ expanded: item.expanded }}
        accessibilityLabel={fmt(M.waitingLabel, { n: item.count })}
      >
        <Icon
          as={item.expanded ? ChevronDown : ChevronRight}
          size={16}
          className="text-muted-foreground"
        />
        <Text variant="section">{fmt(M.waiting, { n: item.count })}</Text>
      </Pressable>
    );
  }
  if (item.type === 'completed') {
    const label = fmt(item.expanded ? M.completed : M.completedToday, { n: item.count });
    return (
      <Pressable
        testID={TestIds.myTasksList.section('completed')}
        onPress={onToggleCompleted}
        className="mt-4 min-h-12 flex-row items-center gap-2 bg-background px-4 active:bg-accent"
        accessibilityRole="button"
        accessibilityState={{ expanded: item.expanded }}
        accessibilityLabel={fmt(M.completedToday, { n: item.count })}
      >
        <Icon
          as={item.expanded ? ChevronDown : ChevronRight}
          size={16}
          className="text-muted-foreground"
        />
        <Text variant="section">{label}</Text>
      </Pressable>
    );
  }
  const { task } = item;
  const project = projectsById.get(task.projectId) ?? null;
  const tags = (task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);
  return (
    <View className="border-b border-border">
      <TaskRow
        testID={TestIds.myTasksList.row(task.id)}
        circleTestID={TestIds.taskRow.circle(task.id)}
        task={task}
        shortId={taskShortId(task, project)}
        projectName={project?.name ?? null}
        statusName={columnOf(project, task.columnId)?.name ?? null}
        tags={tags}
        pinned={pinned.has(`${task.projectId}/${task.id}`)}
        checked={lingering.has(task.id) ? true : undefined}
        nowMs={nowMs}
        onOpen={onOpen}
        onToggle={onToggle}
        assignees={task.assigneeIds.map((id) => directory.person(id))}
      />
    </View>
  );
}
