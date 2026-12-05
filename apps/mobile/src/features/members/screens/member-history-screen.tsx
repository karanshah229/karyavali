import { Stack, useLocalSearchParams } from 'expo-router';
import { ListFilter } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { millis, useProject, useProjectHistory, useProjectRole } from '@/data';
import { dayTitle } from '@/features/history/domain/history-groups';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { relativeTime } from '@/lib/time';
import { useAuthStore } from '@/stores/auth';

import { ProjectHistoryList } from '../components/project-history-list';
import {
  matchesProjectFilter,
  PROJECT_HISTORY_FILTERS,
  projectHistorySentence,
  type ProjectHistoryFilter,
  type ProjectSentence,
} from '../domain/project-history';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

type Row = ProjectSentence & { time: string | null };

/**
 * J13 Member history: project events, newest first, by day (T8 layout). From M4 the Owner
 * gets a filter "All" · "People" · "Fields and rules" (12B.18); Members and Viewers keep the
 * people events only and never see the filter (16.3).
 */
export function MemberHistoryScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const pid = useAuthStore((s) => s.pid);
  const history = useProjectHistory(projectId);
  const { role } = useProjectRole(useProject(projectId).data);
  const isOwner = role === 'owner';
  const [chosen, setChosen] = React.useState<ProjectHistoryFilter>('all');
  const filter: ProjectHistoryFilter = isOwner ? chosen : 'people';
  const menu = React.useRef<MenuHandle>(null);
  const ids = React.useMemo(
    () =>
      history.data.flatMap((e) =>
        [
          e.actorId,
          (e.meta as { personId?: string; toPersonId?: string } | null)?.personId,
          (e.meta as { toPersonId?: string } | null)?.toPersonId,
        ].filter((id): id is string => typeof id === 'string'),
      ),
    [history.data],
  );
  const directory = usePersonDirectory(ids);
  const [now] = React.useState(() => Date.now());

  const groups = React.useMemo(() => {
    const out: { title: string; rows: Row[] }[] = [];
    for (const e of history.data) {
      if (!matchesProjectFilter(e.type, filter)) continue;
      const s = projectHistorySentence(e, { viewerId: pid, nameOf: (id) => directory.nameOf(id) });
      if (!s) continue;
      const at = millis(e.at);
      const title = at ? dayTitle(at, now) : '';
      const row = { ...s, time: at ? relativeTime(at, now) : null };
      const last = out[out.length - 1];
      if (last && last.title === title) last.rows.push(row);
      else out.push({ title, rows: [row] });
    }
    return out;
  }, [history.data, pid, directory, now, filter]);

  return (
    <View testID={TestIds.memberHistory.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: MS.history.title,
          headerRight: isOwner
            ? () => (
                <Pressable
                  testID={TestIds.memberHistory.filter}
                  onPress={() => menu.current?.present()}
                  className="h-12 w-12 items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={`${MS.history.filterLabel}, ${MS.history.filters[filter]}`}
                >
                  <Icon as={ListFilter} size={22} className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView contentContainerClassName="gap-4 p-4 pb-12">
        {history.loading ? (
          <View className="gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </View>
        ) : groups.length === 0 ? (
          filter === 'all' ? (
            <ProjectHistoryList sentences={[]} />
          ) : (
            <Text testID={TestIds.memberHistory.empty} variant="muted" className="px-4 py-3">
              {MS.history.emptyFiltered}
            </Text>
          )
        ) : (
          groups.map((g) => (
            <View key={g.title} className="gap-2">
              {g.title ? (
                <Text variant="section" role="heading" className="px-4">
                  {g.title}
                </Text>
              ) : null}
              <View className="overflow-hidden rounded-xl bg-card">
                <ProjectHistoryList sentences={g.rows} />
              </View>
            </View>
          ))
        )}
      </ScrollView>
      {isOwner ? (
        <OptionMenu
          ref={menu}
          title={MS.history.filterLabel}
          sections={[
            {
              options: PROJECT_HISTORY_FILTERS.map((f) => ({
                key: f,
                label: MS.history.filters[f],
                checked: f === filter,
                testID: TestIds.memberHistory.filterOption(f),
              })),
            },
          ]}
          onSelect={(key) => setChosen(key as ProjectHistoryFilter)}
        />
      ) : null}
    </View>
  );
}
