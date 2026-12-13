import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';
import { S } from '@/i18n';

export default function MyTasksLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={tabRootOptions(S.shell.tabs.myTasks)} />
    </TabStack>
  );
}
