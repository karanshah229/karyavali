import { Search } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { EmptyState } from '@/components/empty-state';

/** X1 Search, M0 empty state (ux-spec S1). M1 adds the search field and on-device results. */
export function SearchScreen() {
  return (
    <View className="flex-1 bg-background">
      <EmptyState
        icon={Search}
        title="Search your tasks"
        body="Find tasks and projects on this phone."
      />
    </View>
  );
}
