import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';
import { S } from '@/i18n';

export default function SearchLayout() {
  return (
    <TabStack>
      <Stack.Screen name="search" options={tabRootOptions(S.shell.tabs.search)} />
    </TabStack>
  );
}
