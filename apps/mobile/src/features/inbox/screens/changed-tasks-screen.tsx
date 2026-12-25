import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { ListX } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import type { BulkListTask } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { GroupItem, groupPositionAt } from '@/components/row-group';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { jobReason } from '@/features/bulk/domain/job-lines';
import { BKS } from '@/features/bulk/strings';
import { TaskRowsSkeleton } from '@/features/tasks/components/task-row-skeleton';
import { taskHref } from '@/features/tasks/navigation';
import { useRouter } from '@/hooks/use-router';

import { useInboxTaskList } from '../data/inbox';

/**
 * The tasks of one bulk change (KD-48): opened from its Inbox row or notification. Titles are as
 * they were when the change was made; a tap opens the task as it is now.
 */
export function ChangedTasksScreen() {
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  const router = useRouter();
  const { data, loading } = useInboxTaskList(itemId ?? '');

  const renderItem = ({ item, index }: { item: BulkListTask; index: number }) => {
    // KD-62, KD-63: tasks that could not be done say why.
    const why = item.code ? jobReason(item.code) : null;
    const meta = [item.projectName, item.shortId, why].filter(Boolean).join(' · ');
    return (
      <GroupItem position={groupPositionAt(index, data.length)} inset={16}>
        <Pressable
          testID={TestIds.bulk.listRow(item.taskId)}
          onPress={() => router.push(taskHref(item.projectId, item.taskId) as never)}
          role="button"
          accessibilityLabel={[item.title, meta].filter(Boolean).join('. ')}
          android_ripple={{ borderless: false }}
          className="min-h-12 justify-center gap-0.5 px-gutter py-3 active:bg-accent"
        >
          <Text numberOfLines={3}>{item.title}</Text>
          {meta ? (
            <Text variant="footnote" className="text-muted-foreground">
              {meta}
            </Text>
          ) : null}
        </Pressable>
      </GroupItem>
    );
  };

  return (
    <View testID={TestIds.bulk.listScreen} className="flex-1 bg-background">
      {loading ? (
        <TaskRowsSkeleton count={4} />
      ) : data.length === 0 ? (
        <EmptyState icon={ListX} title={BKS.list.empty} body={BKS.list.emptyBody} />
      ) : (
        <FlashList
          data={data}
          renderItem={renderItem}
          keyExtractor={(t) => `${t.projectId}/${t.taskId}`}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 32 }}
        />
      )}
    </View>
  );
}
