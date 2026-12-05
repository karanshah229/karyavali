import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack } from '@/components/navigation/tab-stack';
import { S } from '@/i18n';

/** I1 Inbox tab (ux-spec 12.2, 12.3). The screen sets its own trailing ⋯ and avatar. */
export default function InboxLayout() {
  return (
    <TabStack>
      <Stack.Screen name="inbox" options={{ title: S.shell.tabs.inbox }} />
    </TabStack>
  );
}
