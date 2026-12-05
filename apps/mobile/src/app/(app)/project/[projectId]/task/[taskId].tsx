import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { TaskDetailScreen } from '@/features/tasks';

/** T3 Task detail: pushed on the app stack, so the tab bar hides (ux-spec change 5). */
export default function TaskDetailRoute() {
  const { projectId, taskId, field } = useLocalSearchParams<{
    projectId: string;
    taskId: string;
    field?: string;
  }>();
  return (
    <TaskDetailScreen
      key={`${projectId}/${taskId}`}
      projectId={projectId}
      taskId={taskId}
      focusFieldId={field ?? null}
    />
  );
}
