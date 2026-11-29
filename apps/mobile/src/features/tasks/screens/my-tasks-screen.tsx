import { ListChecks } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { formatToday, TabSubtitle } from '@/components/navigation/tab-subtitle';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

/** T1 My Tasks, M0 empty state (ux-spec S1). M1 adds the sectioned list and the "+" button. */
export function MyTasksScreen() {
  return (
    <View testID={TestIds.myTasks.screen} className="flex-1 bg-background">
      <TabSubtitle text={formatToday(new Date())} />
      <EmptyState
        icon={ListChecks}
        title={S.myTasks.emptyTitle}
        body={S.myTasks.emptyBody}
        titleTestID={TestIds.myTasks.emptyTitle}
      />
    </View>
  );
}
