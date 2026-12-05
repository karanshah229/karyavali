import { shortTaskId, type Column, type Priority, type StatusCategory } from '@karyavali/shared';

import { taskDueMs, taskStartMs } from '@/data/dates';
import type { ProjectDoc, TaskDoc } from '@/data/types';

/** Pure helpers over the data layer's view models (src/data, owned by mobile-board). */

/** Due date as the UI holds it (date-only = local noon of the floating day, E60). */
export function dueMs(task: Pick<TaskDoc, 'dueAt' | 'dueHasTime' | 'dueDate'>): number | null {
  return taskDueMs(task);
}

export function startMs(
  task: Pick<TaskDoc, 'startAt' | 'startHasTime' | 'startDate'>,
): number | null {
  return taskStartMs(task);
}

/** "HOME-12", or null while the number is pending (offline-created). */
export function taskShortId(
  task: Pick<TaskDoc, 'number'>,
  project: Pick<ProjectDoc, 'key'> | null | undefined,
): string | null {
  return project ? shortTaskId(project.key, task.number) : null;
}

export function columnOf(
  project: Pick<ProjectDoc, 'columns'> | null | undefined,
  columnId: string,
): Column | null {
  return project?.columns.find((c) => c.id === columnId) ?? null;
}

export function isDone(task: Pick<TaskDoc, 'statusCategory'>): boolean {
  return task.statusCategory === 'done';
}

/** Statuses grouped by type, in board order (T4 menu sections). */
export function columnsByCategory(
  project: Pick<ProjectDoc, 'columns'> | null | undefined,
): Record<StatusCategory, Column[]> {
  const out: Record<StatusCategory, Column[]> = { open: [], in_progress: [], done: [] };
  for (const c of project?.columns ?? []) out[c.category].push(c);
  return out;
}

export const PRIORITY_ORDER: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];

/** Sort rank: urgent 0 … low 3, none 4. */
export function priorityRank(p: Priority | null | undefined): number {
  return p ? PRIORITY_ORDER.indexOf(p) : PRIORITY_ORDER.length;
}
