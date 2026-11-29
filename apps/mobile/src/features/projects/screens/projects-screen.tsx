import { Folder } from 'lucide-react-native';
import * as React from 'react';
import { FlatList, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt, S } from '@/i18n';
import { relativeTime } from '@/lib/time';

import { useProjects, type ProjectItem } from '../data/use-projects';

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

/**
 * J1 Projects, M0: live list of my projects. The Personal project appears right after sign-up;
 * until it exists a skeleton shows (with "Still loading…" after 10 s), then the empty state.
 * Rows open the project screen in M1.
 */
export function ProjectsScreen() {
  const { projects, loading } = useProjects();
  const elapsed = useElapsed([STILL_LOADING_MS, PERSONAL_WAIT_MS]);
  const [now] = React.useState(() => Date.now());
  const waiting = loading || (projects.length === 0 && elapsed < PERSONAL_WAIT_MS);

  return (
    <View testID={TestIds.projects.screen} className="flex-1 bg-background">
      {waiting ? (
        <View>
          <TabSubtitle />
          <View
            testID={TestIds.projects.skeleton}
            className="mx-4 mt-2 overflow-hidden rounded-xl"
            accessible
            accessibilityLabel={S.projects.loading}
          >
            {[0, 1, 2].map((i) => (
              <View key={i} className="min-h-16 flex-row items-center gap-3 bg-card px-4 py-3">
                <Skeleton className="size-10 rounded-lg" />
                <View className="flex-1 gap-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </View>
              </View>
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
      ) : projects.length === 0 ? (
        <>
          <TabSubtitle />
          <EmptyState
            icon={Folder}
            title={S.projects.emptyTitle}
            body={S.projects.emptyBody}
            titleTestID={TestIds.projects.emptyTitle}
          />
        </>
      ) : (
        <FlatList
          testID={TestIds.projects.list}
          data={projects}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={<TabSubtitle />}
          contentContainerClassName="pb-8"
          contentInsetAdjustmentBehavior="automatic"
          renderItem={({ item, index }) => (
            <ProjectRow
              project={item}
              first={index === 0}
              last={index === projects.length - 1}
              now={now}
            />
          )}
        />
      )}
    </View>
  );
}

/** Two letters for the project tile: "Personal" → "PE", "Home setup" → "HS". */
export function projectInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

const ProjectRow = React.memo(function ProjectRow({
  project,
  first,
  last,
  now,
}: {
  project: ProjectItem;
  first: boolean;
  now: number;
  last: boolean;
}) {
  const subtitle = project.updatedAtMs
    ? fmt(S.projects.updated, { time: relativeTime(project.updatedAtMs, now) })
    : null;
  return (
    <View
      testID={project.personal ? TestIds.projects.personalRow : TestIds.projects.row(project.id)}
      className={`mx-4 min-h-16 flex-row items-center gap-3 bg-card px-4 py-3 ${first ? 'mt-2 rounded-t-xl' : ''} ${last ? 'rounded-b-xl' : 'border-b border-border'}`}
      accessible
      accessibilityLabel={[project.name, subtitle].filter(Boolean).join(', ')}
    >
      <View className="size-10 items-center justify-center rounded-lg bg-primary">
        <Text variant="subhead" className="font-semibold text-primary-foreground">
          {projectInitials(project.name)}
        </Text>
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{project.name}</Text>
        {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
      </View>
    </View>
  );
});
