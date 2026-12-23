import * as React from 'react';

import { Fab } from '@/components/ui/fab';
import { TestIds } from '@/constants/test-ids';
import { useRouter } from '@/hooks/use-router';

import { newTaskHref, type NewTaskContext } from '../new-task';
import { taskStrings as T } from '../strings';

/** Floating "+" ("New task", ux-spec §9.8): opens T3 as a new-task draft. Last child of the screen. */
export function NewTaskFab({
  context,
  testID = TestIds.newTask.fab,
}: {
  context?: NewTaskContext;
  testID?: string;
}) {
  const router = useRouter();
  return (
    <Fab
      accessibilityLabel={T.newTask.newTask}
      testID={testID}
      onPress={() => router.push(newTaskHref(context))}
    />
  );
}
