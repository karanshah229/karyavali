import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { newTaskContextOf } from '@/features/tasks/new-task';
import { NewTaskScreen } from '@/features/tasks/screens/new-task-screen';

/** New task (D7/D8): T3 as a draft, pushed over the tabs like task detail. */
export default function NewTaskRoute() {
  const params = useLocalSearchParams<{ projectId?: string; columnId?: string; dueMs?: string }>();
  const context = newTaskContextOf(params);
  return <NewTaskScreen context={context} />;
}
