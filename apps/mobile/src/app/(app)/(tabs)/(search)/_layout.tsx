import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';

export default function SearchLayout() {
  return (
    <TabStack>
      <Stack.Screen name="search" options={tabRootOptions('Search')} />
    </TabStack>
  );
}
