import * as React from 'react';
import { View } from 'react-native';

import { SegmentedControl } from '@/components/ui/segmented-control';
import { TestIds } from '@/constants/test-ids';
import type { CommentDoc } from '@/data/collab-mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { HistorySection } from '@/features/history/components/history-section';
import type { SentenceAction } from '@/features/history/domain/history-sentences';

import { CS } from '../collab-strings';
import { CommentsSection } from './comments/comments-section';

import type { TaskRights } from '../domain/access';
import type { PeopleDirectory } from '../hooks/use-people-directory';

export type ActivityTab = 'comments' | 'history';

type Props = {
  task: TaskDoc;
  project: ProjectDoc | null;
  tab: ActivityTab;
  onTab(tab: ActivityTab): void;
  comments: readonly CommentDoc[];
  commentsLoading: boolean;
  rights: TaskRights;
  directory: PeopleDirectory;
  viewerId: string | null;
  onHistoryAction(action: SentenceAction): void;
  taskLabel?: (taskId: string) => string | null;
};

/**
 * T3 activity (ux-spec 12.4.6): segmented "Comments · History". Comments oldest first; the
 * screen pins the composer under the task while Comments is selected (KD-38,
 * `DetailScrollWithComposer`). History newest first as in M1. Both lists
 * sit on the same `--card` group surface (`rounded-group`, rows at the row inset; KD-10.11).
 */
export function ActivitySection({
  task,
  project,
  tab,
  onTab,
  comments,
  commentsLoading,
  rights,
  directory,
  viewerId,
  onHistoryAction,
  taskLabel,
}: Props) {
  return (
    <View className="mt-groups gap-stack">
      <SegmentedControl<ActivityTab>
        accessibilityLabel={CS.activity.label}
        value={tab}
        onChange={onTab}
        options={[
          {
            value: 'comments',
            label: CS.activity.comments,
            testID: TestIds.taskCollab.activityComments,
          },
          {
            value: 'history',
            label: CS.activity.history,
            testID: TestIds.taskCollab.activityHistory,
          },
        ]}
      />
      {tab === 'comments' ? (
        <CommentsSection
          task={task}
          comments={comments}
          loading={commentsLoading}
          rights={rights}
          directory={directory}
          viewerId={viewerId}
        />
      ) : (
        <HistorySection
          task={task}
          project={project}
          showHeader={false}
          onAction={onHistoryAction}
          taskLabel={taskLabel}
        />
      )}
    </View>
  );
}
