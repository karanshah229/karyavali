import { Stack } from 'expo-router';
import { ListFilter } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { useProject, useTask, useTaskHistory } from '@/data';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';

import { HistoryList } from '../components/history-list';
import { HistorySkeleton } from '../components/history-skeleton';
import { useHistoryGroups } from '../hooks/use-history';
import { historyStrings as H } from '../strings';

import type { HistoryFilter } from '../domain/history-sentences';

const FILTERS: HistoryFilter[] = ['all', 'status', 'fields', 'comments', 'people'];

/** T8 Full history: every entry, grouped by day, with a filter menu. Read-only (append-only). */
export function FullHistoryScreen({ projectId, taskId }: { projectId: string; taskId: string }) {
  const insets = useSafeAreaInsets();
  const task = useTask(projectId, taskId).data;
  const project = useProject(projectId).data;
  const { data: events, loading, unconfirmed } = useTaskHistory(projectId, taskId);
  const [filter, setFilter] = React.useState<HistoryFilter>('all');
  const menu = React.useRef<MenuHandle>(null);

  return (
    <View testID={TestIds.history.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: H.title,
          headerRight: () => (
            <Pressable
              testID={TestIds.history.filter}
              onPress={() => menu.current?.present()}
              className="h-12 w-12 items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={`${H.filterLabel}, ${H.filters[filter]}`}
            >
              <Icon as={ListFilter} size="lg" className="text-primary" />
            </Pressable>
          ),
        }}
      />
      {task ? (
        <HistoryBody
          task={task}
          project={project}
          events={events}
          waiting={events.length === 0 && (loading || !!unconfirmed)}
          filter={filter}
          bottom={insets.bottom}
        />
      ) : null}
      <OptionMenu
        ref={menu}
        title={H.filterLabel}
        sections={[
          {
            options: FILTERS.map((f) => ({
              key: f,
              label: H.filters[f],
              checked: f === filter,
              testID: TestIds.history.filterOption(f),
            })),
          },
        ]}
        onSelect={(key) => setFilter(key as HistoryFilter)}
      />
    </View>
  );
}

function HistoryBody({
  task,
  project,
  events,
  waiting,
  filter,
  bottom,
}: {
  task: NonNullable<ReturnType<typeof useTask>['data']>;
  project: ReturnType<typeof useProject>['data'];
  events: ReturnType<typeof useTaskHistory>['data'];
  /** The server has not answered yet: "No history yet" may be wrong (KD-66). */
  waiting: boolean;
  filter: HistoryFilter;
  bottom: number;
}) {
  const { groups } = useHistoryGroups({ task, project, events, byDay: true, filter });
  if (groups.length === 0 && waiting) return <HistorySkeleton />;
  if (groups.length === 0)
    return (
      <View testID={TestIds.history.empty} className="flex-1">
        <EmptyState
          icon={ListFilter}
          title={H.title}
          body={filter === 'all' ? H.empty : H.emptyFiltered}
        />
      </View>
    );
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: bottom + 24 }}
    >
      <HistoryList groups={groups} project={project} />
    </ScrollView>
  );
}
