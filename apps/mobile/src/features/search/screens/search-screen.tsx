import { FlashList } from '@shopify/flash-list';
import { ArrowRight, Clock, FileText, Folder, Search, SearchX } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, TextInput, View } from 'react-native';

import { Callout } from '@/components/callout';
import { EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { GroupItem, groupPositionAt, type GroupPosition } from '@/components/row-group';
import { SearchFilterBar, type SearchFilterBarTestIDs } from '@/components/search-filter-bar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePinLookup, useVisibleCorpus } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { LS } from '@/features/board/m3-strings';
import { BS } from '@/features/board/strings';
import { BKS, BulkBar, SelectButton, SelectionContext } from '@/features/bulk';
import { useCrossProjectSelection } from '@/features/bulk/hooks/use-cross-project-selection';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { TASK_ROW_TEXT_INSET, TaskRow } from '@/features/tasks/components/task-row';
import { waitingWords } from '@/features/tasks/domain/approver';
import {
  assignedPeople,
  countPicks,
  NO_PICKS,
  pickChoices,
  type Picks,
} from '@/features/tasks/domain/project-people';
import { columnOf } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import { usePeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { taskHref } from '@/features/tasks/navigation';
import { useRouter } from '@/hooks/use-router';
import { fmt, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import {
  DEFAULT_SEARCH_SCOPE,
  SearchFilterSheet,
  SearchSortSheet,
} from '../components/search-sheets';
import {
  buildSearchIndex,
  highlightParts,
  searchIndex,
  sortSearchTasks,
  tasksInScope,
  type SearchScope,
  type SearchSort,
} from '../domain/search-index';
import { useSearchFocusRequest } from '../focus-request';
import { useRecentSearches, type RecentEntry } from '../stores/recent-searches';
import { searchStrings as X } from '../strings';

const DEBOUNCE_MS = 150;
const PROJECTS_PREVIEW = 3;
/** F-6: the shared bar; box and × keep their M1 ids (`search.input`, `search.clear`). */
const BAR_IDS: SearchFilterBarTestIDs = {
  input: TestIds.searchTab.input,
  clear: TestIds.searchTab.clear,
  filter: TestIds.searchFilterBar.filter('search'),
  sort: TestIds.searchFilterBar.sort('search'),
};

/** Text column of the project rows and "Show all": 16 + the 20 folder icon + 12. */
const PROJECT_TEXT_INSET = 48;

type Row =
  | { type: 'header'; key: string; title: string; count: number; first: boolean; testID: string }
  | {
      type: 'jump';
      key: string;
      task: TaskDoc;
      shortId: string;
      movedFrom?: string;
      importedFrom?: string;
    }
  | { type: 'project'; key: string; project: ProjectDoc; position: GroupPosition }
  | { type: 'showAll'; key: string }
  | {
      type: 'task';
      key: string;
      task: TaskDoc;
      shortId: string | null;
      projectName: string;
      position: GroupPosition;
    };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * X1 Search: on-device search over cached tasks and projects (works offline). Recent searches
 * before typing; results grouped into Projects (3, then "Show all") and Tasks; an exact short ID
 * jumps to the top as "Go to HOME-12". Matches are bold, never colour alone.
 */
export function SearchScreen() {
  const router = useRouter();
  // F-6: tapping the Search tab again focuses the box.
  const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  useSearchFocusRequest(inputRef);
  const corpus = useVisibleCorpus();
  const completion = useTaskCompletion();
  const assigneeIds = React.useMemo(
    () => [...new Set(corpus.tasks.flatMap((t) => t.assigneeIds))],
    [corpus.tasks],
  );
  const directory = usePeopleDirectory(assigneeIds);
  const { tasks: pinned } = usePinLookup();
  const recent = useRecentSearches((s) => s.recent);
  const [query, setQuery] = React.useState('');
  const [scope, setScope] = React.useState<SearchScope>(DEFAULT_SEARCH_SCOPE);
  const [picks, setPicks] = React.useState<Picks>(NO_PICKS);
  const me = useAuthStore((s) => s.pid);
  const [sort, setSort] = React.useState<SearchSort>('relevance');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [sortOpen, setSortOpen] = React.useState(false);
  const [allProjects, setAllProjects] = React.useState(false);
  const debounced = useDebounced(query, DEBOUNCE_MS);

  const index = React.useMemo(
    () =>
      buildSearchIndex(
        corpus.projects,
        corpus.tasks,
        (id) => directory.person(id).name,
        corpus.taskOnlyProjectIds,
      ),
    [corpus.projects, corpus.tasks, directory, corpus.taskOnlyProjectIds],
  );
  const results = React.useMemo(() => {
    const r = searchIndex(index, debounced, scope, picks);
    return sort === 'relevance' ? r : { ...r, tasks: sortSearchTasks(r.tasks, sort) };
  }, [index, debounced, scope, picks, sort]);
  const choices = React.useMemo(
    () => pickChoices(tasksInScope(index, scope), picks, assignedPeople),
    [index, scope, picks],
  );
  const pickCount = countPicks(picks);
  const resetFilters = () => {
    setScope(DEFAULT_SEARCH_SCOPE);
    setPicks(NO_PICKS);
  };
  const projectsById = React.useMemo(
    () => new Map(corpus.projects.map((p) => [p.id, p])),
    [corpus.projects],
  );
  const hasQuery = debounced.trim().length > 0;
  const total = results.tasks.length + results.projects.length + (results.jump ? 1 : 0);

  React.useEffect(() => {
    if (hasQuery)
      AccessibilityInfo.announceForAccessibility(
        plural(total, { one: X.resultsOne, other: X.resultsCount }),
      );
  }, [hasQuery, total]);

  const rows = React.useMemo<Row[]>(() => {
    const out: Row[] = [];
    if (results.jump)
      out.push({
        type: 'jump',
        key: 'jump',
        task: results.jump.task,
        shortId: results.jump.shortId,
        movedFrom: results.jump.movedFrom,
        importedFrom: results.jump.importedFrom,
      });
    if (results.projects.length > 0) {
      out.push({
        type: 'header',
        key: 'h:projects',
        title: X.projects,
        count: results.projects.length,
        first: !results.jump,
        testID: TestIds.searchTab.projectsSection,
      });
      const shown = allProjects ? results.projects : results.projects.slice(0, PROJECTS_PREVIEW);
      // "Show all" is the group's last row.
      const more = !allProjects && results.projects.length > PROJECTS_PREVIEW;
      shown.forEach((p, i) =>
        out.push({
          type: 'project',
          key: `p:${p.id}`,
          project: p,
          position: groupPositionAt(i, shown.length + (more ? 1 : 0)),
        }),
      );
      if (more) out.push({ type: 'showAll', key: 'showAll' });
    }
    if (results.tasks.length > 0) {
      out.push({
        type: 'header',
        key: 'h:tasks',
        title: X.tasks,
        count: results.tasks.length,
        first: !results.jump && results.projects.length === 0,
        testID: TestIds.searchTab.tasksSection,
      });
      results.tasks.forEach((r, i) =>
        out.push({
          type: 'task',
          key: `t:${r.task.projectId}/${r.task.id}`,
          ...r,
          position: groupPositionAt(i, results.tasks.length),
        }),
      );
    }
    return out;
  }, [results, allProjects]);

  const remember = () => useRecentSearches.getState().addQuery(debounced);

  const openTask = React.useCallback(
    (task: TaskDoc) => {
      if (hasQuery) remember();
      useRecentSearches
        .getState()
        .addTask({ projectId: task.projectId, taskId: task.id, title: task.title });
      router.push(taskHref(task.projectId, task.id) as never);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router, hasQuery, debounced],
  );

  const toggle = React.useCallback(
    (task: TaskDoc) => {
      const project = projectsById.get(task.projectId);
      if (project)
        completion.toggle(project, task, {
          onlyOwnCompletion: corpus.taskOnlyProjectIds.has(project.id),
        });
    },
    [projectsById, completion, corpus.taskOnlyProjectIds],
  );

  // KD-48 selecting: the task results; projects and "Go to" are not selectable.
  const found = React.useMemo(
    () => (hasQuery ? results.tasks.map((r) => r.task) : []),
    [hasQuery, results.tasks],
  );
  const bulk = useCrossProjectSelection({
    shown: found,
    rows: found,
    tasks: corpus.tasks,
    fromCache: !!corpus.fromCache,
    projectsById,
    taskOnly: corpus.taskOnlyProjectIds,
    completion,
  });
  const { selection } = bulk;

  const renderTitle = React.useCallback(
    (title: string) =>
      highlightParts(title, results.terms).map((part, i) =>
        part.match ? (
          <Text key={i} className="font-bold">
            {part.text}
          </Text>
        ) : (
          <React.Fragment key={i}>{part.text}</React.Fragment>
        ),
      ),
    [results.terms],
  );

  const nowMs = useNow();
  const renderItem = ({ item }: { item: Row }) => {
    switch (item.type) {
      case 'header':
        return (
          <GroupHeader
            testID={item.testID}
            title={item.title}
            count={item.count}
            first={item.first}
            action={
              selection.active && item.key === 'h:tasks'
                ? {
                    label: BKS.selectAll,
                    accessibilityLabel: fmt(BKS.selectAllIn, { group: item.title }),
                    testID: TestIds.bulk.selectAllIn('tasks'),
                    onPress: selection.selectAll,
                  }
                : null
            }
          />
        );
      case 'jump':
        return (
          <Callout
            testID={TestIds.searchTab.goToId}
            className="mx-gutter mt-3"
            tone="primary"
            icon={ArrowRight}
            onPress={() => openTask(item.task)}
            accessibilityLabel={[
              fmt(X.goTo, { id: item.movedFrom ?? item.shortId }),
              item.movedFrom ? fmt(LS.move.nowId, { id: item.shortId }) : null,
              item.importedFrom ? fmt(X.importedFrom, { id: item.importedFrom }) : null,
              item.task.title,
            ]
              .filter(Boolean)
              .join(', ')}
          >
            <View>
              <Text className="font-semibold text-primary">
                {fmt(X.goTo, { id: item.movedFrom ?? item.shortId })}
              </Text>
              {item.movedFrom ? (
                <Text
                  testID={TestIds.taskM3.movedSubtitle(item.task.id)}
                  variant="footnote"
                  className="text-muted-foreground"
                >
                  {fmt(LS.move.nowId, { id: item.shortId })}
                </Text>
              ) : null}
              {item.importedFrom ? (
                <Text variant="footnote" className="text-muted-foreground">
                  {fmt(X.importedFrom, { id: item.importedFrom })}
                </Text>
              ) : null}
              <Text variant="footnote" numberOfLines={2}>
                {item.task.title}
              </Text>
            </View>
          </Callout>
        );
      case 'project':
        return (
          <GroupItem position={item.position} inset={PROJECT_TEXT_INSET}>
            <Pressable
              testID={TestIds.searchTab.projectRow(item.project.id)}
              onPress={() => {
                remember();
                router.push({
                  pathname: '/project/[projectId]',
                  params: { projectId: item.project.id },
                } as never);
              }}
              className="min-h-12 flex-row items-center gap-3 px-gutter py-2 active:bg-accent"
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={fmt(X.projectRowLabel, { name: item.project.name })}
            >
              <Icon as={Folder} size="md" className="text-muted-foreground" />
              <Text className="flex-1">{renderTitle(item.project.name)}</Text>
            </Pressable>
          </GroupItem>
        );
      case 'showAll':
        return (
          <GroupItem position="last" inset={PROJECT_TEXT_INSET}>
            <Pressable
              testID={TestIds.searchTab.projectsShowAll}
              onPress={() => setAllProjects(true)}
              className="min-h-12 justify-center pl-12 pr-gutter active:bg-accent"
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
            >
              <Text className="text-primary">{X.showAll}</Text>
            </Pressable>
          </GroupItem>
        );
      default: {
        const project = projectsById.get(item.task.projectId) ?? null;
        const tags = (item.task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);
        return (
          <GroupItem position={item.position} inset={TASK_ROW_TEXT_INSET}>
            <TaskRow
              testID={TestIds.searchTab.taskRow(item.task.id)}
              circleTestID={TestIds.taskRow.circle(item.task.id)}
              task={item.task}
              shortId={item.shortId}
              projectName={item.projectName}
              statusName={columnOf(project, item.task.columnId)?.name ?? null}
              tags={tags}
              pinned={pinned.has(`${item.task.projectId}/${item.task.id}`)}
              waiting={waitingWords(item.task, project)}
              renderTitle={renderTitle}
              nowMs={nowMs}
              onOpen={openTask}
              onToggle={toggle}
              onMenu={bulk.openMenu}
              assignees={item.task.assigneeIds.map((id) => directory.person(id))}
              projectTaskOnly={corpus.taskOnlyProjectIds.has(item.task.projectId)}
              projectChipTestID={
                corpus.taskOnlyProjectIds.has(item.task.projectId)
                  ? TestIds.collabMeta.searchTaskOnlyChip(item.task.id)
                  : undefined
              }
            />
          </GroupItem>
        );
      }
    }
  };

  return (
    <SelectionContext.Provider value={selection}>
      <View testID={TestIds.search.screen} className="flex-1 bg-background">
        <TabSubtitle />
        {selection.active ? (
          <BulkBar
            {...bulk.bar}
            className="mx-gutter mb-stack mt-1"
            filter={{ shown: found.length, total: corpus.tasks.length }}
          />
        ) : (
          <SearchFilterBar
            className="px-gutter pb-stack pt-1"
            inputRef={inputRef}
            search={query}
            onSearchChange={(text) => {
              setQuery(text);
              setAllProjects(false);
            }}
            onSubmitEditing={remember}
            placeholder={X.placeholder}
            searchLabel={X.placeholder}
            plainText
            testIDs={BAR_IDS}
            onFilterPress={() => setFilterOpen(true)}
            filterCount={(scope === DEFAULT_SEARCH_SCOPE ? 0 : 1) + pickCount}
            onSortPress={() => setSortOpen(true)}
            activeSort={sort === 'relevance' ? null : X.sorts[sort]}
            trailing={
              found.length > 0 ? (
                <SelectButton place="search" onPress={() => selection.start()} />
              ) : null
            }
          />
        )}

        {!hasQuery ? (
          recent.length > 0 ? (
            <Recent
              recent={recent}
              onQuery={(text) => setQuery(text)}
              onTask={(e) => router.push(taskHref(e.projectId, e.taskId) as never)}
            />
          ) : (
            <EmptyState
              icon={Search}
              title={X.emptyTitle}
              body={X.emptyBody}
              titleTestID={TestIds.search.emptyTitle}
            />
          )
        ) : rows.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={fmt(X.noResultsTitle, { q: debounced.trim() })}
            body={pickCount > 0 ? BS.noResults.body : X.noResultsBody}
            action={
              pickCount > 0
                ? {
                    label: BS.noResults.action,
                    testID: TestIds.searchTab.clearFilters,
                    onPress: resetFilters,
                  }
                : undefined
            }
            titleTestID={TestIds.searchTab.noResults}
          />
        ) : (
          <FlashList
            data={rows}
            renderItem={renderItem}
            keyExtractor={(r) => r.key}
            getItemType={(r) => r.type}
            extraData={selection.active}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: 32 }}
          />
        )}
        <SearchFilterSheet
          open={filterOpen}
          onClose={() => setFilterOpen(false)}
          scope={scope}
          onScopeChange={setScope}
          picks={picks}
          onPicksChange={(patch) => setPicks((p) => ({ ...p, ...patch }))}
          onReset={resetFilters}
          sections={{ choices, projectsById, directory, me }}
        />
        <SearchSortSheet
          open={sortOpen}
          onClose={() => setSortOpen(false)}
          sort={sort}
          onSortChange={setSort}
        />
        {bulk.element}
        {completion.element}
      </View>
    </SelectionContext.Provider>
  );
}

function Recent({
  recent,
  onQuery,
  onTask,
}: {
  recent: RecentEntry[];
  onQuery(text: string): void;
  onTask(entry: Extract<RecentEntry, { kind: 'task' }>): void;
}) {
  return (
    <View>
      {/* Header text at 32, like GroupHeader; "Clear" ends 16 inside the group's edge. */}
      <View className="mx-gutter flex-row items-center justify-between pl-gutter">
        <Text testID={TestIds.searchTab.recentHeader} variant="section" role="heading">
          {X.recent}
        </Text>
        <Pressable
          testID={TestIds.searchTab.recentClear}
          onPress={() => useRecentSearches.getState().clear()}
          className="min-h-12 justify-center px-gutter"
          accessibilityRole="button"
          accessibilityLabel={X.clearRecentLabel}
        >
          <Text className="text-primary">{X.clearRecent}</Text>
        </Pressable>
      </View>
      {recent.map((entry, i) => (
        <GroupItem
          key={entry.kind === 'query' ? `q:${entry.text}` : `t:${entry.projectId}/${entry.taskId}`}
          position={groupPositionAt(i, recent.length)}
          inset={PROJECT_TEXT_INSET}
        >
          <Pressable
            testID={TestIds.searchTab.recentRow(i)}
            onPress={() => (entry.kind === 'query' ? onQuery(entry.text) : onTask(entry))}
            className="min-h-12 flex-row items-center gap-3 px-gutter py-2 active:bg-accent"
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={
              entry.kind === 'query'
                ? fmt(X.recentQueryLabel, { q: entry.text })
                : fmt(X.recentTaskLabel, { title: entry.title })
            }
          >
            <Icon
              as={entry.kind === 'query' ? Clock : FileText}
              size="md"
              className="text-muted-foreground"
            />
            <Text className="flex-1">{entry.kind === 'query' ? entry.text : entry.title}</Text>
          </Pressable>
        </GroupItem>
      ))}
    </View>
  );
}
