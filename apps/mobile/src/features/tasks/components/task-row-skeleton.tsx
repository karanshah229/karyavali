import * as React from 'react';
import { View } from 'react-native';

import { GroupItem, groupPositionAt } from '@/components/row-group';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { TASK_ROW_TEXT_INSET } from './task-row';

/** Title widths, so the placeholder rows do not look like one stamped shape. */
const TITLE_WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-3/5', 'w-4/5'] as const;

/**
 * Loading placeholder shaped like a group of task rows (ux-spec §9.6, audit P14): a group-header
 * bar at the header text inset, then `count` rows in an inset rounded group, each with the 24
 * circle in the 48 leading column, a title line and a shorter meta line, separated by the same
 * inset hairlines as the real rows (`TaskRowFrame`).
 */
export function TaskRowsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View>
      {/* GroupHeader: 48 high, text at 32 from the screen edge. */}
      <View className="min-h-12 justify-center px-8">
        <Skeleton className="h-3 w-24" />
      </View>
      {Array.from({ length: count }, (_, i) => (
        <GroupItem key={i} position={groupPositionAt(i, count)} inset={TASK_ROW_TEXT_INSET}>
          <View className="min-h-12 flex-row items-start pl-1">
            <View className="size-12 items-center justify-center">
              <Skeleton className="size-6 rounded-pill" />
            </View>
            <View className="flex-1 gap-1 py-3 pr-gutter">
              <View className="h-6 justify-center">
                <Skeleton className={cn('h-4', TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
              </View>
              <View className="h-[18px] justify-center">
                <Skeleton className="h-3 w-1/3" />
              </View>
            </View>
          </View>
        </GroupItem>
      ))}
    </View>
  );
}
