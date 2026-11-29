import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';

export default function MyTasksLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={tabRootOptions('My Tasks')} />
    </TabStack>
  );
}
