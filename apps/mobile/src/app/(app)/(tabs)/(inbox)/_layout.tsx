import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack } from '@/components/navigation/tab-stack';
import { BKS } from '@/features/bulk/strings';
import { S } from '@/i18n';

/** I1 Inbox tab (ux-spec 12.2, 12.3). The screen sets its own trailing ⋯. */
export default function InboxLayout() {
  return (
    <TabStack>
      <Stack.Screen name="inbox" options={{ title: S.shell.tabs.inbox }} />
      <Stack.Screen name="changed-tasks/[itemId]" options={{ title: BKS.list.title }} />
    </TabStack>
  );
}
