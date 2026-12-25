import * as React from 'react';
import { View } from 'react-native';

import { Skeleton } from '@/components/ui/skeleton';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

/** History on its way (KD-66): in place of "No history yet" until the server has answered. */
export function HistorySkeleton() {
  return (
    <View
      testID={TestIds.history.skeleton}
      className="gap-3 px-4 py-3"
      accessible
      accessibilityLabel={S.common.stillLoading}
    >
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-3/5" />
    </View>
  );
}
