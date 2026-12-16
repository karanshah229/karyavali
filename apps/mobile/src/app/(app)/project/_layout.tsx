import * as React from 'react';

import { MainLandmark } from '@/components/main-landmark';
import { TabStack } from '@/components/navigation/tab-stack';

/**
 * Screens pushed over the tab shell (tab bar hidden): task detail and its full History
 * (`/project/[projectId]/task/[taskId]`, owned by the tasks feature). The project screen itself
 * lives in the Projects tab (`(tabs)/(projects)/project/[projectId]`).
 */
export default function ProjectStackLayout() {
  return (
    <MainLandmark>
      <TabStack />
    </MainLandmark>
  );
}
