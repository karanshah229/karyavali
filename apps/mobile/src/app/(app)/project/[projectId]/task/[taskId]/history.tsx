import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { FullHistoryScreen } from '@/features/history';

/** T8 Full history (push). */
export default function TaskHistoryRoute() {
  const { projectId, taskId } = useLocalSearchParams<{ projectId: string; taskId: string }>();
  return <FullHistoryScreen projectId={projectId} taskId={taskId} />;
}
