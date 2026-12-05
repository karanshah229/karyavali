import { Stack, useLocalSearchParams } from 'expo-router';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { millis, useProjectHistory } from '@/data';
import { dayTitle } from '@/features/history/domain/history-groups';
import { relativeTime } from '@/lib/time';
import { useAuthStore } from '@/stores/auth';

import { ProjectHistoryList } from '../components/project-history-list';
import { projectHistorySentence, type ProjectSentence } from '../domain/project-history';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

type Row = ProjectSentence & { time: string | null };

/** J13 Member history: every member event of the project, newest first, by day (T8 layout). */
export function MemberHistoryScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const pid = useAuthStore((s) => s.pid);
  const history = useProjectHistory(projectId);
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
  }, [history.data, pid, directory, now]);

  return (
    <View testID={TestIds.memberHistory.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: MS.history.title }} />
      <ScrollView contentContainerClassName="gap-4 p-4 pb-12">
        {history.loading ? (
          <View className="gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </View>
        ) : groups.length === 0 ? (
          <ProjectHistoryList sentences={[]} />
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
    </View>
  );
}
