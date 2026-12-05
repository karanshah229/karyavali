import {
  doc,
  serverTimestamp,
  updateDoc,
  type DocumentData,
} from '@react-native-firebase/firestore';

import { paths, setRepeat, stopRepeat, type Recurrence } from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { commit } from './write';

/**
 * Repeat writes (M3, ux-spec 12A.14): T21/T22 set or change the repeat, "Never" stops it. The
 * Function creates the next task when the task is completed and writes History; removing the due
 * date stops the repeat through `updateTask({ dueAt: null, repeating: true })`.
 */
export function setTaskRepeat(
  projectId: string,
  taskId: string,
  recurrence: Recurrence | null,
): void {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  const patch = recurrence
    ? setRepeat<unknown>(pid, recurrence, serverTimestamp())
    : stopRepeat<unknown>(pid, serverTimestamp());
  commit(updateDoc(doc(db(), paths.task(projectId, taskId)), patch as DocumentData), {
    label: 'Edit task',
    projectId,
    taskId,
  });
}
