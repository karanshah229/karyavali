import { Stack, useLocalSearchParams } from 'expo-router';
import { ListFilter } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { EmptyRow } from '@/components/empty-state';
import { ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { TestIds } from '@/constants/test-ids';
import { millis, useProject, useProjectHistory, useProjectRole } from '@/data';
import { dayTitle } from '@/features/history/domain/history-groups';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { useTimeAgo } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { projectHistoryRows } from '../components/project-history-list';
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
  const timeAgo = useTimeAgo();

  const groups = React.useMemo(() => {
    const out: { title: string; rows: Row[] }[] = [];
    for (const e of history.data) {
      if (!matchesProjectFilter(e.type, filter)) continue;
      const s = projectHistorySentence(e, { viewerId: pid, nameOf: (id) => directory.nameOf(id) });
      if (!s) continue;
      const at = millis(e.at);
      const title = at ? dayTitle(at, now) : '';
      const row = { ...s, time: at ? timeAgo(at, now) : null };
      const last = out[out.length - 1];
      if (last && last.title === title) last.rows.push(row);
      else out.push({ title, rows: [row] });
    }
    return out;
  }, [history.data, pid, directory, now, filter, timeAgo]);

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
                  <Icon as={ListFilter} size="lg" className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView contentContainerClassName="gap-groups p-gutter pb-12">
        {history.loading ? (
          // Shaped like a day of history: its header, then rows of a sentence and a time.
          <View className="gap-stack">
            <Skeleton className="mx-gutter my-0.5 h-3 w-24" />
            <View className="overflow-hidden rounded-group bg-card">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="min-h-12 justify-center gap-1.5 px-gutter py-3">
                  <Skeleton className="h-3.5 w-4/5" />
                  <Skeleton className="h-3 w-1/5" />
                </View>
              ))}
            </View>
          </View>
        ) : groups.length === 0 ? (
          // One muted line on the background, no group: the screen is a sub-list of the members
          // screen, not a place to start something (KD-10.13).
          <EmptyRow
            testID={TestIds.memberHistory.empty}
            text={filter === 'all' ? MS.history.empty : MS.history.emptyFiltered}
          />
        ) : (
          groups.map((g) => (
            <ListSection key={g.title} header={g.title || undefined}>
              {projectHistoryRows(g.rows)}
            </ListSection>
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
