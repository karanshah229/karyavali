import { beginInProgress } from '@/lib/in-progress';

/**
 * KD-91: tasks whose photo to finish is being prepared, from the moment the camera or gallery
 * returns until the write. Every screen looks here, so no second photo is asked for or written.
 */
const preparing = new Map<string, () => void>();

type TaskRef = { projectId: string; id: string };
const keyOf = (task: TaskRef) => `${task.projectId}/${task.id}`;

export function isPreparingPhoto(task: TaskRef): boolean {
  return preparing.has(keyOf(task));
}

/** False when a photo of this task is being prepared already. */
export function beginPhoto(task: TaskRef): boolean {
  if (isPreparingPhoto(task)) return false;
  preparing.set(keyOf(task), beginInProgress());
  return true;
}

export function endPhoto(task: TaskRef): void {
  preparing.get(keyOf(task))?.();
  preparing.delete(keyOf(task));
}
