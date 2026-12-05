import { Stack, useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ListChecks,
  Menu,
  PartyPopper,
  UserRound,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, SectionList, View } from 'react-native';

import { SAVED_FILTER_LIMIT } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { ProfileButton } from '@/components/navigation/profile-button';
import { formatToday, TabSubtitle } from '@/components/navigation/tab-subtitle';
import { Icon } from '@/components/ui/icon';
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
import { useSavedFilters } from '@/data/saved-filters';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useSavedFilterManager } from '@/features/board/components/saved-filter-dialogs';
import {
  myTasksSummary,
  myTasksToQuery,
  queryToMyTasks,
  sameQuery,
} from '@/features/board/domain/saved-filter-query';
import { BS } from '@/features/board/strings';
import { WelcomeCard } from '@/features/inbox/components/welcome-card';
import { openQuickAdd, QuickAddFab } from '@/features/quick-add';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { TaskRow } from '@/features/tasks/components/task-row';
import { columnOf, taskShortId } from '@/features/tasks/domain/task-view';
import { useNow } from '@/features/tasks/hooks/use-now';
import {
  usePeopleDirectory,
  type PeopleDirectory,
} from '@/features/tasks/hooks/use-people-directory';
import { taskHref } from '@/features/tasks/navigation';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import {
  buildMyTasks,
  myTasksEmptyState,
  toSections,
  type MyTasksItem,
  type MyTasksSection,
} from '../domain/sections';
import { useMyTasksOptions } from '../stores/my-tasks-options';
import { myTasksStrings as M } from '../strings';

/** A completed row stays in place this long so a mistaken tap can be undone (ux-spec 9.2). */
const LINGER_MS = 1500;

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
  const optionsMenu = React.useRef<MenuHandle>(null);
  // Saved filters of My Tasks (12.14): a section in View options, "Save current view…".
  const me = useAuthStore((s) => s.pid);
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
  const projectNames = React.useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p.name])),
    [projects],
  );
  const nowMs = useNow();
  const items = React.useMemo(
    () =>
      buildMyTasks({
        tasks: visibleTasks,
        pid,
        projectNames,
        pinned,
        nowMs,
        options,
        lingering,
        completedExpanded,
        waitingExpanded,
        taskOnlyProjects,
      }),
    // nowMs refreshes with every data change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      visibleTasks,
      pid,
      projectNames,
      pinned,
      options,
      lingering,
      completedExpanded,
      waitingExpanded,
      taskOnlyProjects,
    ],
  );
  const empty = loading ? null : myTasksEmptyState(visibleTasks, items, options);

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
        directory={directory}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectsById, pinned, lingering, open, toggle, directory],
  );

  const choose = (key: string) => {
    const [k, v] = key.split(':') as [string, string];
    if (k === 'show') options.set({ show: v as 'mine' | 'created' });
    else if (k === 'group') options.set({ group: v as 'due' | 'project' });
    else if (k === 'sort') options.set({ sort: v as 'due' | 'priority' });
    else if (k === 'completed') options.set({ showCompleted: !options.showCompleted });
    else if (k === 'saved') {
      const f = saved.place.find((x) => x.id === v);
      if (f) options.set(queryToMyTasks(f.query));
    } else if (k === 'manage') {
      const f = saved.place.find((x) => x.id === v);
      if (f) savedManager.openManage(f);
    } else if (k === 'save') savedManager.openSave(myTasksSummary(options, M.options));
  };
  const savedSection = {
    title: BS.savedFilters.section,
    options: [
      ...saved.place.map((f) => ({
        key: `saved:${f.id}`,
        label: f.name,
        checked: activeSaved?.id === f.id,
        testID: TestIds.savedFilters.myTasksItem(f.id),
      })),
      ...(activeSaved
        ? [
            {
              key: `manage:${activeSaved.id}`,
              label: fmt(BS.savedFilters.editFilter, { name: activeSaved.name }),
              testID: TestIds.savedFilters.myTasksEdit,
            },
          ]
        : []),
      ...(saved.place.length < SAVED_FILTER_LIMIT && !activeSaved
        ? [
            {
              key: 'save:view',
              label: BS.savedFilters.saveView,
              testID: TestIds.savedFilters.myTasksSaveView,
            },
          ]
        : []),
    ],
  };

  return (
    <View testID={TestIds.myTasks.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          headerRight: () => (
            <View className="flex-row items-center">
              <Pressable
                testID={TestIds.myTasksList.viewOptions}
                onPress={() => optionsMenu.current?.present()}
                className="h-12 w-12 items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={M.viewOptions}
              >
                <Icon as={Menu} size={22} className="text-primary" />
              </Pressable>
              <ProfileButton />
            </View>
          ),
        }}
      />
      <TabSubtitle text={formatToday(new Date(nowMs))} />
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
            onPress: () => openQuickAdd(),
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
      ) : (
        <List items={items} renderItem={renderItem} />
      )}

      <OptionMenu
        ref={optionsMenu}
        title={M.viewOptions}
        onSelect={choose}
        sections={[
          {
            title: M.options.show,
            options: [
              { key: 'show:mine', label: M.options.mine, checked: options.show === 'mine' },
              {
                key: 'show:created',
                label: M.options.created,
                checked: options.show === 'created',
              },
            ],
          },
          {
            title: M.options.group,
            options: [
              { key: 'group:due', label: M.options.byDue, checked: options.group === 'due' },
              {
                key: 'group:project',
                label: M.options.byProject,
                checked: options.group === 'project',
              },
            ],
          },
          {
            title: M.options.sort,
            options: [
              { key: 'sort:due', label: M.options.due, checked: options.sort === 'due' },
              {
                key: 'sort:priority',
                label: M.options.priority,
                checked: options.sort === 'priority',
              },
            ],
          },
          {
            options: [
              {
                key: 'completed:toggle',
                label: M.options.showCompleted,
                checked: options.showCompleted,
                testID: TestIds.myTasksList.completedToggle,
              },
            ],
          },
          ...(savedSection.options.length ? [savedSection] : []),
        ]}
      />
      {savedManager.element}
      <QuickAddFab testID={TestIds.myTasksList.fab} />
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
  directory,
}: ItemProps) {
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
