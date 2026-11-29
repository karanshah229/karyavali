import { Search } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

/** X1 Search, M0 placeholder (ux-spec S1). M1 adds the search field and on-device results. */
export function SearchScreen() {
  return (
    <View testID={TestIds.search.screen} className="flex-1 bg-background">
      <TabSubtitle />
      <EmptyState
        icon={Search}
        title={S.search.emptyTitle}
        body={S.search.emptyBody}
        titleTestID={TestIds.search.emptyTitle}
      />
    </View>
  );
}
