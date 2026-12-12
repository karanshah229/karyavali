import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Clock,
  FileText,
  Folder,
  Search,
  SearchX,
  X as XIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, TextInput, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePinLookup, useVisibleCorpus } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { LS } from '@/features/board/m3-strings';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { TaskRow } from '@/features/tasks/components/task-row';
import { columnOf } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import { usePeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { taskHref } from '@/features/tasks/navigation';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import {
  buildSearchIndex,
  highlightParts,
  searchIndex,
  type SearchScope,
} from '../domain/search-index';
import { useSearchFocusRequest } from '../focus-request';
import { useRecentSearches, type RecentEntry } from '../stores/recent-searches';
import { searchStrings as X } from '../strings';

const DEBOUNCE_MS = 150;
const PROJECTS_PREVIEW = 3;
const SCOPES: SearchScope[] = ['all', 'notDone', 'done', 'archived'];

type Row =
  | { type: 'header'; key: string; title: string; testID: string }
  | {
      type: 'jump';
      key: string;
      task: TaskDoc;
      shortId: string;
      movedFrom?: string;
      importedFrom?: string;
    }
  | { type: 'project'; key: string; project: ProjectDoc }
  | { type: 'showAll'; key: string }
  | { type: 'task'; key: string; task: TaskDoc; shortId: string | null; projectName: string };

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
  const { colors } = useColorScheme();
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
  const [scope, setScope] = React.useState<SearchScope>('notDone');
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
  const results = React.useMemo(
    () => searchIndex(index, debounced, scope),
    [index, debounced, scope],
  );
  const projectsById = React.useMemo(
    () => new Map(corpus.projects.map((p) => [p.id, p])),
    [corpus.projects],
  );
  const hasQuery = debounced.trim().length > 0;
  const total = results.tasks.length + results.projects.length + (results.jump ? 1 : 0);

  React.useEffect(() => {
    if (hasQuery)
      AccessibilityInfo.announceForAccessibility(
        total === 1 ? X.resultsOne : fmt(X.resultsCount, { n: total }),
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
        testID: TestIds.searchTab.projectsSection,
      });
      const shown = allProjects ? results.projects : results.projects.slice(0, PROJECTS_PREVIEW);
      for (const p of shown) out.push({ type: 'project', key: `p:${p.id}`, project: p });
      if (!allProjects && results.projects.length > PROJECTS_PREVIEW)
        out.push({ type: 'showAll', key: 'showAll' });
    }
    if (results.tasks.length > 0) {
      out.push({
        type: 'header',
        key: 'h:tasks',
        title: X.tasks,
        testID: TestIds.searchTab.tasksSection,
      });
      for (const r of results.tasks)
        out.push({ type: 'task', key: `t:${r.task.projectId}/${r.task.id}`, ...r });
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
          <Text
            testID={item.testID}
            variant="section"
            role="heading"
            className="bg-background px-4 pb-1 pt-4"
          >
            {item.title}
          </Text>
        );
      case 'jump':
        return (
          <Pressable
            testID={TestIds.searchTab.goToId}
            onPress={() => openTask(item.task)}
            className="mx-4 mt-3 min-h-12 flex-row items-center gap-3 rounded-lg bg-primary-tint px-4 active:opacity-90"
            accessibilityRole="button"
            accessibilityLabel={[
              fmt(X.goTo, { id: item.movedFrom ?? item.shortId }),
              item.movedFrom ? fmt(LS.move.nowId, { id: item.shortId }) : null,
              item.importedFrom ? fmt(X.importedFrom, { id: item.importedFrom }) : null,
              item.task.title,
            ]
              .filter(Boolean)
              .join(', ')}
          >
            <Icon as={ArrowRight} size={20} className="text-primary" />
            <View className="flex-1 py-2">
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
          </Pressable>
        );
      case 'project':
        return (
          <Pressable
            testID={TestIds.searchTab.projectRow(item.project.id)}
            onPress={() => {
              remember();
              router.push({
                pathname: '/project/[projectId]',
                params: { projectId: item.project.id },
              } as never);
            }}
            className="min-h-12 flex-row items-center gap-3 border-b border-border bg-card px-4 py-2 active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={fmt(X.projectRowLabel, { name: item.project.name })}
          >
            <Icon as={Folder} size={20} className="text-primary" />
            <Text className="flex-1">{renderTitle(item.project.name)}</Text>
          </Pressable>
        );
      case 'showAll':
        return (
          <Pressable
            testID={TestIds.searchTab.projectsShowAll}
            onPress={() => setAllProjects(true)}
            className="min-h-12 justify-center bg-card px-4 active:bg-accent"
            accessibilityRole="button"
          >
            <Text className="text-primary">{X.showAll}</Text>
          </Pressable>
        );
      default: {
        const project = projectsById.get(item.task.projectId) ?? null;
        const tags = (item.task.tagIds ?? []).map((id) => project?.tags[id]).filter((t) => !!t);
        return (
          <View className="border-b border-border">
            <TaskRow
              testID={TestIds.searchTab.taskRow(item.task.id)}
              circleTestID={TestIds.taskRow.circle(item.task.id)}
              task={item.task}
              shortId={item.shortId}
              projectName={item.projectName}
              statusName={columnOf(project, item.task.columnId)?.name ?? null}
              tags={tags}
              pinned={pinned.has(`${item.task.projectId}/${item.task.id}`)}
              renderTitle={renderTitle}
              nowMs={nowMs}
              onOpen={openTask}
              onToggle={toggle}
              assignees={item.task.assigneeIds.map((id) => directory.person(id))}
              projectTaskOnly={corpus.taskOnlyProjectIds.has(item.task.projectId)}
              projectChipTestID={
                corpus.taskOnlyProjectIds.has(item.task.projectId)
                  ? TestIds.collabMeta.searchTaskOnlyChip(item.task.id)
                  : undefined
              }
            />
          </View>
        );
      }
    }
  };

  return (
    <View testID={TestIds.search.screen} className="flex-1 bg-background">
      <TabSubtitle />
      <View className="px-4 pb-2 pt-1">
        <View className="min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-card px-3">
          <Icon as={Search} size={18} className="text-muted-foreground" />
          <TextInput
            ref={inputRef}
            testID={TestIds.searchTab.input}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setAllProjects(false);
            }}
            onSubmitEditing={remember}
            placeholder={X.placeholder}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={X.placeholder}
            accessibilityRole="search"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="never"
            className="min-h-12 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
          {query ? (
            <Pressable
              testID={TestIds.searchTab.clear}
              onPress={() => setQuery('')}
              className="h-12 w-12 items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={X.clear}
            >
              <Icon as={XIcon} size={18} className="text-muted-foreground" />
            </Pressable>
          ) : null}
        </View>
        {query.trim() ? (
          <View
            className="mt-2 flex-row flex-wrap gap-2"
            accessibilityRole="radiogroup"
            accessibilityLabel={X.scopeLabel}
          >
            {SCOPES.map((s) => (
              <Pressable
                key={s}
                testID={TestIds.searchTab.scope(s)}
                onPress={() => setScope(s)}
                hitSlop={4}
                className={cn(
                  'min-h-10 justify-center rounded-full border px-3',
                  s === scope ? 'border-primary bg-primary-tint' : 'border-input bg-card',
                )}
                accessibilityRole="radio"
                accessibilityState={{ selected: s === scope, checked: s === scope }}
              >
                <Text variant="subhead" className={cn(s === scope && 'font-semibold text-primary')}>
                  {X.scopes[s]}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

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
          body={X.noResultsBody}
          titleTestID={TestIds.searchTab.noResults}
        />
      ) : (
        <FlashList
          data={rows}
          renderItem={renderItem}
          keyExtractor={(r) => r.key}
          getItemType={(r) => r.type}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: 32 }}
        />
      )}
      {completion.element}
    </View>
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
    <View className="px-4">
      <View className="flex-row items-center justify-between pt-2">
        <Text testID={TestIds.searchTab.recentHeader} variant="section" role="heading">
          {X.recent}
        </Text>
        <Pressable
          testID={TestIds.searchTab.recentClear}
          onPress={() => useRecentSearches.getState().clear()}
          className="min-h-12 justify-center px-2"
          accessibilityRole="button"
          accessibilityLabel={X.clearRecentLabel}
        >
          <Text className="text-primary">{X.clearRecent}</Text>
        </Pressable>
      </View>
      <View className="overflow-hidden rounded-lg bg-card">
        {recent.map((entry, i) => (
          <Pressable
            key={
              entry.kind === 'query' ? `q:${entry.text}` : `t:${entry.projectId}/${entry.taskId}`
            }
            testID={TestIds.searchTab.recentRow(i)}
            onPress={() => (entry.kind === 'query' ? onQuery(entry.text) : onTask(entry))}
            className="min-h-12 flex-row items-center gap-3 border-b border-border px-4 py-2 active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={
              entry.kind === 'query'
                ? fmt(X.recentQueryLabel, { q: entry.text })
                : fmt(X.recentTaskLabel, { title: entry.title })
            }
          >
            <Icon
              as={entry.kind === 'query' ? Clock : FileText}
              size={18}
              className="text-muted-foreground"
            />
            <Text className="flex-1">{entry.kind === 'query' ? entry.text : entry.title}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
