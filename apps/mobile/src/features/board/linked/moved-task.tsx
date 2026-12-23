import { Stack } from 'expo-router';
import { FolderInput } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, View } from 'react-native';

import { resolveMovedTask } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { TestIds } from '@/constants/test-ids';
import { isPermissionDenied, useProject, useTask, type TaskDoc } from '@/data';
import { usePeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';

import { LS } from '../m3-strings';
import { taskHref } from '../navigation';

/** True for the tombstone a moved task leaves on its old path (move.ts). */
export const isMovedTombstone = (task: Pick<TaskDoc, 'movedTo'> | null | undefined) =>
  resolveMovedTask(task) !== null;

/**
 * T3 on a moved task's old path (ux-spec 12A.7): follows `movedTo` when the new task can be read
 * (announces "Moved to {project}"), else the 9.6 state "This task was moved".
 */
export function MovedTask({ task }: { task: TaskDoc }) {
  const router = useRouter();
  const to = resolveMovedTask(task);
  const moved = useTask(to?.projectId ?? null, to?.taskId ?? null);
  const target = useProject(moved.data ? to?.projectId : null).data;
  const directory = usePeopleDirectory([task.lastModifiedBy]);
  const readable = !!moved.data && !moved.data.deletedAt;
  const refused = moved.missing || isPermissionDenied(moved.error);

  React.useEffect(() => {
    if (!readable || !to) return;
    if (target?.name)
      AccessibilityInfo.announceForAccessibility(fmt(LS.move.movedTo, { project: target.name }));
    router.replace(taskHref(to.projectId, to.taskId));
  }, [readable, to, target?.name, router]);

  if (!refused)
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Stack.Screen options={{ title: '', headerShown: true }} />
        <ActivityIndicator />
      </View>
    );

  return (
    <View testID={TestIds.taskM3.movedState} className="flex-1 bg-background">
      <Stack.Screen options={{ title: '', headerShown: true }} />
      <EmptyState
        icon={FolderInput}
        title={LS.move.movedTitle}
        body={fmt(LS.move.movedBody, { name: directory.nameOf(task.lastModifiedBy) })}
        action={{ label: LS.move.goBack, onPress: () => router.back() }}
      />
    </View>
  );
}
