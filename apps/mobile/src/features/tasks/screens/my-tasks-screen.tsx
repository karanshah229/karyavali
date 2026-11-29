import { ListChecks } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { EmptyState } from '@/components/empty-state';

/** T1 My Tasks, M0 empty state (ux-spec S1). M1 adds the sectioned list and the "+" button. */
export function MyTasksScreen() {
  return (
    <View className="flex-1 bg-background">
      <EmptyState icon={ListChecks} title="Nothing here yet" body="Your tasks will show up here." />
    </View>
  );
}
