import * as React from 'react';
import { View } from 'react-native';

import { GroupItem, groupPositionAt } from '@/components/row-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { cn } from '@/lib/utils';

import { INBOX_ROW_TEXT_INSET } from './inbox-row';
import { IS } from '../strings';

const SENTENCE_WIDTHS = ['w-4/5', 'w-3/5', 'w-11/12', 'w-2/3', 'w-3/4'] as const;

/** Loading, in the shape of the list (ux-spec 12.3): a day header, then five rows in a group. */
export function InboxSkeleton() {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(t);
  }, []);
  return (
    <View testID={TestIds.inbox.skeleton} accessibilityLabel={IS.loading}>
      <View className="min-h-12 justify-center px-8">
        <Skeleton className="h-3 w-16" />
      </View>
      {SENTENCE_WIDTHS.map((width, i) => (
        <GroupItem
          key={width}
          position={groupPositionAt(i, SENTENCE_WIDTHS.length)}
          inset={INBOX_ROW_TEXT_INSET}
        >
          <View className="flex-row gap-3 px-gutter py-3">
            <Skeleton className="size-10 rounded-pill" />
            <View className="flex-1 gap-1">
              <View className="h-6 justify-center">
                <Skeleton className={cn('h-4', width)} />
              </View>
              <View className="h-[18px] justify-center">
                <Skeleton className="h-3 w-1/3" />
              </View>
            </View>
          </View>
        </GroupItem>
      ))}
      {slow ? (
        <Text variant="muted" className="px-8 pt-3">
          {IS.stillLoading}
        </Text>
      ) : null}
    </View>
  );
}
