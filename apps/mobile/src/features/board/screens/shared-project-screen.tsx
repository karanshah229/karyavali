import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { FolderX, ListTodo } from 'lucide-react-native';
import * as React from 'react';
import { SectionList, useWindowDimensions, View } from 'react-native';

import { shortTaskId } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { HEADER_TITLE_VARIANT, headerTitleMinScale } from '@/components/navigation/header-title';
import { GroupItem, groupPosition } from '@/components/row-group';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePinLookup, useWriteErrors, type SharedProject, type TaskDoc } from '@/data';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { blockerResolver, useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { CompletionCircle } from '@/features/tasks/components/task-bits';
import { TASK_ROW_TEXT_INSET, TaskRowFrame } from '@/features/tasks/components/task-row';
import { TaskRowsSkeleton } from '@/features/tasks/components/task-row-skeleton';
import { taskStrings as T } from '@/features/tasks/strings';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { TaskMeta } from '../components/task-card';
import { canWorkOn, cardInfo, childrenByParent } from '../domain/card';
import { sharedSections } from '../domain/shared-project';
import { PROJECTS_HREF, taskHref } from '../navigation';
import { useBoardPrefs, useProjectPrefs } from '../stores/board-prefs';
import { BS } from '../strings';

/**
 * J3 for someone in the project with own tasks only (KD-79, KD-103, ux-spec 12.4.9a): a list by
 * Status of the tasks assigned to them and the subtasks below, or that there are none right now. No other view, no menu, people,
 * settings, History or "Add task": those are for members, and most of a board would be missing.
 */
export function SharedProjectScreen({ shared }: { shared: SharedProject }) {
  const { project, tasks, loading } = shared;
  const router = useRouter();
  const refreshControl = usePullToRefresh();
  const { fontScale } = useWindowDimensions();
  const pid = useAuthStore((s) => s.pid);
  const { tasks: pinned } = usePinLookup();
  const errors = useWriteErrors((s) => s.errors);
  const prefs = useProjectPrefs(project?.id ?? '');
  const completion = useTaskCompletion();
  const [now] = React.useState(() => Date.now());
  const directory = usePersonDirectory(
    React.useMemo(() => [...new Set(tasks.flatMap((t) => t.assigneeIds))], [tasks]),
  );
  useDocumentTitle(project?.name);

  const byId = React.useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const infos = React.useMemo(() => {
    if (!project) return new Map<string, ReturnType<typeof cardInfo>>();
    const ctx = {
      projectKey: project.key,
      approval: project,
      columns: project.columns,
      tags: project.tags,
      children: childrenByParent(tasks),
      pinned,
      failed: new Set(errors.map((e) => e.taskId).filter((id): id is string => !!id)),
      nowMs: now,
      person: (id: string) => {
        const p = directory.get(id);
        return { name: p.name, avatarUrl: p.avatarUrl, dormant: p.dormant };
      },
    };
    return new Map(tasks.map((t) => [t.id, cardInfo(t, ctx)]));
  }, [project, tasks, pinned, errors, now, directory]);
  const sections = React.useMemo(
    () =>
      sharedSections(project?.columns ?? [], tasks, now).map(({ column, tasks: all }) => {
        // As in the List view: many done tasks start folded.
        const folded =
          prefs.collapsed.includes(column.id) ||
          (column.category === 'done' && all.length > 5 && !prefs.touched.includes(column.id));
        return { key: column.id, title: column.name, count: all.length, folded, all };
      }),
    [project?.columns, tasks, now, prefs.collapsed, prefs.touched],
  );

  if (!project)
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

  const complete = (task: TaskDoc) => {
    completion.toggle(project, task, {
      onlyOwnCompletion: true,
      resolveBlocker: blockerResolver(tasks, () => project),
      onDone: (moved) => {
        if (moved && task.statusCategory !== 'done')
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
    });
  };

  return (
    <View testID={TestIds.project.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => null,
          headerTitle: () => (
            <View
              testID={TestIds.project.title}
              role="heading"
              className="min-h-12 shrink flex-row items-center gap-2"
            >
              <ProjectIcon
                name={project.name}
                color={project.color}
                avatar={project.avatar}
                size={24}
              />
              <Text
                variant={HEADER_TITLE_VARIANT}
                numberOfLines={1}
                adjustsFontSizeToFit={fontScale > 1}
                minimumFontScale={headerTitleMinScale(fontScale)}
                className="shrink"
              >
                {project.name}
              </Text>
            </View>
          ),
        }}
      />
      {loading ? (
        <TaskRowsSkeleton count={4} />
      ) : tasks.length === 0 ? (
        <EmptyState
          testID={TestIds.project.sharedEmpty}
          icon={ListTodo}
          title={BS.sharedEmpty.title}
          body={BS.sharedEmpty.body}
        />
      ) : (
        <SectionList
          testID={TestIds.project.sharedList}
          refreshControl={refreshControl}
          sections={sections.map((s) => ({ ...s, data: s.folded ? [] : s.all }))}
          keyExtractor={(t) => t.id}
          stickySectionHeadersEnabled
          contentContainerClassName="pb-6"
          renderSectionHeader={({ section }) => (
            <GroupHeader
              testID={TestIds.listView.section(section.key)}
              title={section.title}
              count={section.count}
              first={section.key === sections[0]?.key}
              expanded={!section.folded}
              onToggle={() =>
                useBoardPrefs.getState().toggleSection(project.id, section.key, !section.folded)
              }
              accessibilityLabel={`${section.title}, ${fmt(BS.filters.count, { n: section.count })}`}
              accessibilityHint={fmt(section.folded ? BS.expand : BS.collapse, {
                section: section.title,
              })}
            />
          )}
          renderItem={({ item, index, section }) => {
            const info = infos.get(item.id);
            if (!info) return null;
            const parent = item.parentId ? byId.get(item.parentId) : undefined;
            const under = parent
              ? fmt(T.detail.subtaskOf, {
                  id: shortTaskId(project.key, parent.number) ?? '',
                  title: parent.title,
                }).replace(/ {2,}/g, ' ')
              : null;
            const done = item.statusCategory === 'done';
            return (
              <GroupItem
                position={groupPosition(index > 0, index < section.data.length - 1)}
                inset={TASK_ROW_TEXT_INSET}
              >
                <TaskRowFrame
                  testID={TestIds.listView.row(item.id)}
                  onPress={() => router.push(taskHref(project.id, item.id))}
                  accessibilityLabel={[info.label, under].filter(Boolean).join('. ')}
                  accessibilityHint={BS.card.open}
                  leading={
                    <CompletionCircle
                      testID={TestIds.listView.circle(item.id)}
                      category={item.statusCategory}
                      title={item.title}
                      waiting={info.waiting}
                      disabled={!canWorkOn(item, project, false, pid)}
                      scaleWithText
                      onPress={() => complete(item)}
                    />
                  }
                >
                  <Text className={cn(done && 'text-muted-foreground line-through')}>
                    {item.title}
                  </Text>
                  {under ? (
                    <Text variant="footnote" className="text-muted-foreground">
                      {under}
                    </Text>
                  ) : null}
                  <TaskMeta info={info} />
                </TaskRowFrame>
              </GroupItem>
            );
          }}
        />
      )}
      {completion.element}
    </View>
  );
}
