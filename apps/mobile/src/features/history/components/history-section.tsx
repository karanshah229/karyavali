import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useTaskHistory } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';

import { HistoryList } from './history-list';
import { HistorySkeleton } from './history-skeleton';
import { useHistoryGroups } from '../hooks/use-history';
import { historyStrings as H } from '../strings';

import type { SentenceAction } from '../domain/history-sentences';

/** Entries shown inside task detail before "Show all history" (ux-spec T3). */
export const DETAIL_HISTORY_LIMIT = 20;

/**
 * T3 activity area. M1: header "HISTORY" and entries. M2 turns the header into a segmented
 * "Comments · History" control: render `<ActivitySection>` with a Comments tab next to this one
 * (the History body below needs no change).
 */
export function HistorySection({
  task,
  project,
  showHeader = true,
  onAction,
  taskLabel,
}: {
  task: TaskDoc;
  project: ProjectDoc | null;
  /** False inside the M2 "Comments · History" control, which names the list itself. */
  showHeader?: boolean;
  onAction?: (action: SentenceAction) => void;
  taskLabel?: (taskId: string) => string | null;
}) {
  const router = useRouter();
  const { data: events, loading, unconfirmed } = useTaskHistory(task.projectId, task.id);
  const { groups, total } = useHistoryGroups({
    task,
    project,
    events,
    byDay: false,
    limit: DETAIL_HISTORY_LIMIT,
    taskLabel,
  });
  return (
    <View testID={TestIds.history.section}>
      {showHeader ? (
        <Text variant="section" role="heading" className="px-4 pb-1 pt-4">
          {H.title}
        </Text>
      ) : null}
      {groups.length === 0 && (loading || unconfirmed) ? (
        <HistorySkeleton />
      ) : groups.length === 0 ? (
        <Text
          testID={TestIds.history.empty}
          variant="footnote"
          className="px-4 py-2 text-muted-foreground"
        >
          {H.empty}
        </Text>
      ) : (
        <HistoryList groups={groups} onAction={onAction} project={project} />
      )}
      {total > DETAIL_HISTORY_LIMIT ? (
        <Pressable
          testID={TestIds.history.showAll}
          onPress={() =>
            router.push({
              pathname: '/project/[projectId]/task/[taskId]/history',
              params: { projectId: task.projectId, taskId: task.id },
            } as never)
          }
          className="mt-2 min-h-12 justify-center rounded-group bg-card px-gutter active:bg-accent"
          accessibilityRole="button"
        >
          <Text className="text-primary">{fmt(H.showAll, { n: total })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
