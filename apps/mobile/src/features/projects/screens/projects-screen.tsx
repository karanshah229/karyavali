import {
  Archive,
  ChevronRight,
  Folder,
  FolderSearch,
  LogOut,
  Pin,
  PinOff,
  Settings,
  UserRound,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, SectionList, View } from 'react-native';

import { SAVED_FILTER_LIMIT } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { GroupItem, groupPosition, groupPositionAt } from '@/components/row-group';
import { SearchFilterBar, searchFilterBarTestIDs } from '@/components/search-filter-bar';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Fab, FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  leaveProject,
  millis,
  pinProject,
  sortProjectsForList,
  unpinProject,
  useAllProjects,
  usePinLookup,
  useOpenProjectsTasks,
  useOpenTasksKnown,
  useSharedProjects,
  type ProjectDoc,
} from '@/data';
import { moveSavedFilterDoc, useSavedFilters } from '@/data/saved-filters';
import { useSavedFilterManager } from '@/features/board/components/saved-filter-dialogs';
import {
  ARCHIVED_PROJECTS_HREF,
  NEW_PROJECT_HREF,
  projectHref,
  projectSubHref,
} from '@/features/board/navigation';
import { Facepile, membersHref } from '@/features/members';
import { MS } from '@/features/members/strings';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRouter } from '@/hooks/use-router';
import { fmt, S, useTimeAgo } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { ProjectIcon } from '../components/project-icon';
import { ProjectListFilterSheet, ProjectListSortSheet } from '../components/project-list-sheets';
import {
  countProjectListFilters,
  DEFAULT_PROJECT_LIST,
  matchesProjectList,
  projectListActive,
  projectListDiffersFromDefault,
  projectListSummary,
  projectListToQuery,
  projectTaskFacts,
  queryToProjectList,
  sortProjectList,
  type ProjectListOptions,
} from '../domain/project-list-filter';
import { PLS } from '../list-strings';
import { PS } from '../strings';

/** Right after sign-up the Personal project is being created by a Function: wait this long. */
const PERSONAL_WAIT_MS = 15_000;
const STILL_LOADING_MS = 10_000;

function useElapsed(limits: number[]): number {
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    const start = Date.now();
    const timers = limits.map((ms) => setTimeout(() => setElapsed(Date.now() - start), ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return elapsed;
}

type Section = { key: 'pinned' | 'projects'; title: string; data: ProjectDoc[] };

/**
 * J1 Projects: the search / filter / sort bar (F-5k), then Pinned (your pin order), then Projects
 * (Personal first, then most recent activity, or the chosen sort), then "Archived projects" with
 * a count. Rows open the project; long-press opens Pin / Project settings / Archive. The floating
 * "+" opens New project.
 */
export function ProjectsScreen() {
  const router = useRouter();
  const refreshControl = usePullToRefresh();
  const pid = useAuthStore((s) => s.pid);
  const all = useAllProjects();
  const { pins, projects: pinnedIds } = usePinLookup();
  // Live tasks of open projects only (counts, due / mine filters): no archived listeners.
  const ownTasks = useOpenProjectsTasks();
  const tasksKnown = useOpenTasksKnown();
  // KD-79, KD-103: projects I am in with own tasks only, with just those tasks.
  const shared = useSharedProjects();
  const sharedIds = React.useMemo(
    () => new Set(shared.projects.map((p) => p.id)),
    [shared.projects],
  );
  const tasks = React.useMemo(() => [...ownTasks, ...shared.tasks], [ownTasks, shared.tasks]);
  const elapsed = useElapsed([STILL_LOADING_MS, PERSONAL_WAIT_MS]);
  const [now] = React.useState(() => Date.now());
  const [menuFor, setMenuFor] = React.useState<ProjectDoc | null>(null);
  const [archiveFor, setArchiveFor] = React.useState<ProjectDoc | null>(null);
  const [leaveFor, setLeaveFor] = React.useState<ProjectDoc | null>(null);
  // F-5k: search, filters and sort; saved views of the Projects list (scope `projects`).
  const [search, setSearch] = React.useState('');
  const [options, setOptions] = React.useState<ProjectListOptions>(DEFAULT_PROJECT_LIST);
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [sortOpen, setSortOpen] = React.useState(false);
  const saved = useSavedFilters('projects');
  const currentQuery = React.useMemo(() => projectListToQuery(options), [options]);
  const activeSaved = saved.place.find((f) => projectListActive(f.query, options)) ?? null;
  const savedManager = useSavedFilterManager({
    scope: 'projects',
    projectId: null,
    all: saved.all,
    currentQuery,
  });

  const allOpen = React.useMemo(
    () => sortProjectsForList([...all.data, ...shared.projects]),
    [all.data, shared.projects],
  );
  const facts = React.useMemo(() => projectTaskFacts(tasks, pid, now), [tasks, pid, now]);
  const narrowed = search.trim().length > 0 || countProjectListFilters(options) > 0;
  const open = React.useMemo(
    () =>
      sortProjectList(
        allOpen.filter((p) => matchesProjectList(p, options, search, facts, sharedIds)),
        options.sort,
      ),
    [allOpen, options, search, facts, sharedIds],
  );
  const archivedCount = all.data.filter((p) => p.archived).length;
  const openCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (t.archived || t.statusCategory === 'done') continue;
      // A shared project lists its subtasks as rows, so they count.
      if (t.parentId && !sharedIds.has(t.projectId)) continue;
      counts.set(t.projectId, (counts.get(t.projectId) ?? 0) + 1);
    }
    return counts;
  }, [tasks, sharedIds]);

  /** Null until the open tasks are known. A project that never had a task has none for sure. */
  const openCountOf = (p: ProjectDoc) =>
    tasksKnown(p.id) || (!sharedIds.has(p.id) && p.nextNumber <= 1)
      ? (openCounts.get(p.id) ?? 0)
      : null;

  const sections: Section[] = React.useMemo(() => {
    const pinnedOrder = pins.filter((p) => p.kind === 'project').map((p) => p.projectId);
    const pinned = pinnedOrder
      .map((id) => open.find((p) => p.id === id))
      .filter((p): p is ProjectDoc => !!p);
    const rest = open.filter((p) => !pinnedIds.has(p.id));
    const list: Section[] = [];
    if (pinned.length > 0) list.push({ key: 'pinned', title: PS.list.pinned, data: pinned });
    if (rest.length > 0) {
      list.push({
        key: 'projects',
        title: pinned.length > 0 ? PS.list.projects : '',
        data: rest,
      });
    }
    return list;
  }, [open, pins, pinnedIds]);

  const waiting = all.loading || (all.data.length === 0 && elapsed < PERSONAL_WAIT_MS);

  // Settings, members and archiving are for its members (KD-79).
  const menuShared = !!menuFor && sharedIds.has(menuFor.id);
  const menuActions: SheetAction[] = menuFor
    ? [
        {
          key: 'pin',
          label: pinnedIds.has(menuFor.id) ? PS.list.unpin : PS.list.pin,
          icon: pinnedIds.has(menuFor.id) ? PinOff : Pin,
          testID: TestIds.projectsList.menuPin,
          onPress: () =>
            pinnedIds.has(menuFor.id) ? unpinProject(menuFor.id) : pinProject(menuFor.id, pins),
        },
        ...(!menuShared
          ? [
              {
                key: 'settings',
                label: PS.list.settings,
                icon: Settings,
                testID: TestIds.projectsList.menuSettings,
                onPress: () => router.push(projectSubHref(menuFor.id, 'settings')),
              },
            ]
          : []),
        // M2a (12.15): Members on shared projects, Leave for non-owners.
        ...(!menuFor.personal && !menuShared
          ? [
              {
                key: 'members',
                label: MS.menu.members,
                icon: UsersRound,
                testID: TestIds.memberEntry.projectsMenuMembers,
                onPress: () => router.push(membersHref(menuFor.id)),
              },
            ]
          : []),
        ...((
          menuShared
            ? shared.leavable.has(menuFor.id)
            : !menuFor.personal && menuFor.ownerId !== pid
        )
          ? [
              {
                key: 'leave',
                label: MS.menu.leave,
                icon: LogOut,
                destructive: true,
                testID: TestIds.memberEntry.projectsMenuLeave,
                onPress: () => setLeaveFor(menuFor),
              },
            ]
          : []),
        ...(menuFor.ownerId === pid
          ? [
              {
                key: 'archive',
                label: PS.list.archive,
                icon: Archive,
                destructive: true,
                testID: TestIds.projectsList.menuArchive,
                onPress: () => setArchiveFor(menuFor),
              },
            ]
          : []),
      ]
    : [];

  const footer = (
    <View className="gap-3 pt-2" style={{ paddingBottom: FAB_CLEARANCE }}>
      {!narrowed && open.length === 1 && open[0]?.personal ? (
        <Text testID={TestIds.projectsList.hint} variant="muted" className="mx-6">
          {PS.list.hint}
        </Text>
      ) : null}
      {archivedCount > 0 ? (
        <Pressable
          testID={TestIds.projectsList.archivedRow}
          onPress={() => router.push(ARCHIVED_PROJECTS_HREF)}
          role="button"
          accessibilityLabel={`${PS.list.archivedRow}, ${archivedCount}`}
          className="mx-4 min-h-12 flex-row items-center gap-3 rounded-group bg-card px-4 py-3 active:bg-accent"
        >
          <Icon as={Archive} size="md" className="text-muted-foreground" />
          <Text className="flex-1">{PS.list.archivedRow}</Text>
          <Text variant="muted">{archivedCount}</Text>
          {Platform.OS === 'ios' ? (
            <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );

  const bar = (
    <SearchFilterBar
      className="mx-gutter mb-stack"
      search={search}
      onSearchChange={setSearch}
      placeholder={PLS.searchPlaceholder}
      searchLabel={PLS.searchLabel}
      testIDs={searchFilterBarTestIDs('projects')}
      onFilterPress={() => setFilterOpen(true)}
      filterCount={countProjectListFilters(options)}
      activeSavedFilter={activeSaved?.name ?? null}
      onSortPress={() => setSortOpen(true)}
      activeSort={options.sort === 'default' ? null : PLS.sorts[options.sort]}
    />
  );
  const header = (
    <>
      <TabSubtitle />
      {bar}
    </>
  );

  return (
    <View testID={TestIds.projects.screen} className="flex-1 bg-background">
      {waiting ? (
        <View>
          <TabSubtitle />
          <View
            testID={TestIds.projects.skeleton}
            className="mt-2"
            accessible
            accessibilityLabel={S.projects.loading}
          >
            {/* Laid out like `ProjectRow` (audit P14): icon, name line, subtitle line, in a group
                with the same inset hairlines. */}
            {SKELETON_WIDTHS.map((width, i) => (
              <GroupItem
                key={width}
                position={groupPositionAt(i, SKELETON_WIDTHS.length)}
                inset={PROJECT_ROW_TEXT_INSET}
              >
                <View className="min-h-16 flex-row items-center gap-3 px-gutter py-3">
                  <Skeleton className="size-10" />
                  <View className="flex-1 gap-0.5">
                    <View className="h-6 justify-center">
                      <Skeleton className={cn('h-4', width)} />
                    </View>
                    <View className="h-5 justify-center">
                      <Skeleton className="h-3 w-1/3" />
                    </View>
                  </View>
                </View>
              </GroupItem>
            ))}
          </View>
          {elapsed >= STILL_LOADING_MS ? (
            <Text
              testID={TestIds.projects.stillLoading}
              variant="muted"
              className="mt-3 text-center"
              accessibilityLiveRegion="polite"
            >
              {S.common.stillLoading}
            </Text>
          ) : null}
        </View>
      ) : open.length === 0 && narrowed && allOpen.length > 0 ? (
        <>
          {header}
          <EmptyState
            icon={FolderSearch}
            title={PLS.noMatchTitle}
            body={PLS.noMatchBody}
            titleTestID={TestIds.projectsListBar.noMatch}
            action={{
              label: PLS.clearFilters,
              testID: TestIds.projectsListBar.clearFilters,
              onPress: () => {
                setSearch('');
                setOptions((o) => ({ ...DEFAULT_PROJECT_LIST, sort: o.sort }));
              },
            }}
          />
          {footer}
        </>
      ) : open.length === 0 ? (
        <>
          <TabSubtitle />
          <EmptyState
            icon={Folder}
            title={PS.list.emptyTitle}
            body={PS.list.emptyBody}
            titleTestID={TestIds.projects.emptyTitle}
            action={{
              label: PS.list.newProject,
              testID: TestIds.projectsList.emptyNewProject,
              onPress: () => router.push(NEW_PROJECT_HREF),
            }}
          />
          {footer}
        </>
      ) : (
        <SectionList
          refreshControl={refreshControl}
          testID={TestIds.projects.list}
          sections={sections}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={footer}
          contentInsetAdjustmentBehavior="automatic"
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text
                testID={
                  section.key === 'pinned'
                    ? TestIds.projectsList.pinnedSection
                    : TestIds.projectsList.projectsSection
                }
                variant="section"
                role="heading"
                className="px-8 pb-2 pt-4"
              >
                {section.title}
              </Text>
            ) : (
              <View className="h-2" />
            )
          }
          renderItem={({ item, index, section }) => (
            <ProjectRow
              project={item}
              first={index === 0}
              last={index === section.data.length - 1}
              pinned={pinnedIds.has(item.id)}
              shared={sharedIds.has(item.id)}
              openCount={openCountOf(item)}
              now={now}
              onPress={() => router.push(projectHref(item.id))}
              onLongPress={() => setMenuFor(item)}
            />
          )}
        />
      )}
      <Fab
        accessibilityLabel={PS.list.newProject}
        testID={TestIds.projectsList.newProject}
        onPress={() => router.push(NEW_PROJECT_HREF)}
      />
      <ProjectListFilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        options={options}
        onChange={setOptions}
        count={open.length}
        saved={{
          items: saved.place,
          activeId: activeSaved?.id ?? null,
          onApply: (id) => {
            const f = saved.place.find((x) => x.id === id);
            if (f) setOptions(queryToProjectList(f.query));
          },
          // D12/D13: tapping the selected one clears it (filters and sort back to default).
          onClear: () => setOptions(DEFAULT_PROJECT_LIST),
          onMove: (id, direction) => moveSavedFilterDoc(saved.place, { id }, direction),
          onOptions: (id) => {
            const f = saved.place.find((x) => x.id === id);
            if (!f) return;
            setFilterOpen(false);
            runAfterSheetsClose(() => savedManager.openManage(f));
          },
        }}
        canSaveFilter={
          projectListDiffersFromDefault(options) &&
          !activeSaved &&
          saved.place.length < SAVED_FILTER_LIMIT
        }
        onSaveFilter={() => {
          setFilterOpen(false);
          runAfterSheetsClose(() => savedManager.openSave(projectListSummary(options)));
        }}
      />
      <ProjectListSortSheet
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        options={options}
        onChange={setOptions}
      />
      {savedManager.element}
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={menuActions}
      />
      <ConfirmDialog
        open={archiveFor !== null}
        onClose={() => setArchiveFor(null)}
        title={fmt(PS.settings.archiveTitle, { project: archiveFor?.name ?? '' })}
        description={PS.settings.archiveBody}
        confirmLabel={PS.settings.archiveConfirm}
        destructive
        onConfirm={() => archiveFor && archiveProject(archiveFor.id)}
      />
      <ConfirmDialog
        open={leaveFor !== null}
        onClose={() => setLeaveFor(null)}
        title={fmt(MS.leave.title, { project: leaveFor?.name ?? '' })}
        description={leaveFor && sharedIds.has(leaveFor.id) ? MS.leave.bodyOwnTasks : MS.leave.body}
        confirmLabel={MS.leave.confirm}
        destructive
        confirmTestID={TestIds.members.leaveConfirm}
        onConfirm={() => leaveFor && leaveProject(leaveFor.id)}
      />
    </View>
  );
}

const SKELETON_WIDTHS = ['w-1/2', 'w-2/5', 'w-3/5'];

/** Hairline inset of a project row: 16 padding + the 40 project icon + 12 gap (design-tokens §7.1). */
const PROJECT_ROW_TEXT_INSET = 68;

type ProjectRowProps = {
  project: ProjectDoc;
  first: boolean;
  last: boolean;
  pinned: boolean;
  /** I am in it with own tasks only (KD-79): person icon, no people, a menu with Pin and Leave. */
  shared: boolean;
  /** Null: not known yet, so the row shows no number. */
  openCount: number | null;
  now: number;
  onPress(): void;
  onLongPress(): void;
};

const ProjectRow = React.memo(function ProjectRow({
  project,
  first,
  last,
  pinned,
  shared,
  openCount,
  now,
  onPress,
  onLongPress,
}: ProjectRowProps) {
  const updated = millis(project.updatedAt);
  const timeAgo = useTimeAgo();
  const time = updated ? timeAgo(updated, now) : '';
  const withCount = (n: number) =>
    shared
      ? fmt(PS.list.subtitleShared, { n })
      : updated
        ? fmt(PS.list.subtitle, { n, time })
        : fmt(PS.list.subtitleOpen, { n });
  const subtitle =
    openCount !== null
      ? withCount(openCount)
      : shared
        ? PS.list.subtitleSharedNoCount
        : updated
          ? fmt(PS.list.subtitleNoCount, { time })
          : '';
  const subtitleText =
    openCount !== null ? (
      <Text variant="muted" className="shrink">
        {subtitle}
      </Text>
    ) : (
      // Takes the room of the text with a number (two lines with large text), so that nothing
      // moves when the number comes.
      <View className="shrink">
        <Text variant="muted" className="opacity-0" aria-hidden>
          {withCount(0)}
        </Text>
        <Text variant="muted" className="absolute inset-x-0 top-0">
          {subtitle}
        </Text>
      </View>
    );
  return (
    <GroupItem position={groupPosition(!first, !last)} inset={PROJECT_ROW_TEXT_INSET}>
      <Pressable
        testID={project.personal ? TestIds.projects.personalRow : TestIds.projects.row(project.id)}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={300}
        role="button"
        accessibilityLabel={[project.name, pinned ? PS.list.pinnedLabel : null, subtitle]
          .filter(Boolean)
          .join(', ')}
        accessibilityActions={[
          { name: 'longpress', label: shared ? PS.list.pin : PS.list.settings },
        ]}
        onAccessibilityAction={() => onLongPress()}
        android_ripple={{ borderless: false }}
        className="min-h-16 flex-row items-center gap-3 px-gutter py-3 active:bg-accent"
      >
        <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} />
        <View className="flex-1 gap-0.5">
          <Text className="font-semibold">{project.name}</Text>
          {shared ? (
            <View
              testID={TestIds.projectsList.sharedRow(project.id)}
              className="flex-row items-center gap-1"
            >
              <Icon as={UserRound} size="sm" scaleWithText className="text-muted-foreground" />
              {subtitleText}
            </View>
          ) : (
            subtitleText
          )}
        </View>
        {!shared && !project.personal && project.memberIds.length >= 2 ? (
          <Facepile
            personIds={project.memberIds}
            testID={TestIds.memberEntry.projectsFacepile(project.id)}
          />
        ) : null}
        {pinned ? <Icon as={Pin} size="sm" className="text-muted-foreground" /> : null}
        {Platform.OS === 'ios' ? (
          <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
        ) : null}
      </Pressable>
    </GroupItem>
  );
});
