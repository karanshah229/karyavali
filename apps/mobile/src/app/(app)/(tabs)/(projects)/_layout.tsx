import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';

export default function ProjectsLayout() {
  return (
    <TabStack>
      <Stack.Screen name="projects" options={tabRootOptions('Projects')} />
    </TabStack>
  );
}
