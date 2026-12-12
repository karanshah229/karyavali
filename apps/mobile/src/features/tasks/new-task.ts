import type { Href } from 'expo-router';

/**
 * Where "New task" was opened from (D7/D8, F-4d i): anywhere (My Tasks: the Personal project,
 * shown as "No project"), or a project with an optional status (column "+ Add task", Board "+")
 * and due date (Calendar day "+").
 */
export type NewTaskContext = {
  projectId?: string;
  columnId?: string;
  /** Calendar: the selected day (local noon) as the due date. */
  dueMs?: number;
};

/** Route of the new-task screen (T3 in its draft state): /project/new-task. */
export function newTaskHref(context: NewTaskContext = {}): Href {
  const params: Record<string, string> = {};
  if (context.projectId) params.projectId = context.projectId;
  if (context.columnId) params.columnId = context.columnId;
  if (context.dueMs != null) params.dueMs = String(context.dueMs);
  return { pathname: '/project/new-task', params } as unknown as Href;
}

/** Reads the route params back into a context (unknown or empty values are dropped). */
export function newTaskContextOf(params: {
  projectId?: string | string[];
  columnId?: string | string[];
  dueMs?: string | string[];
}): NewTaskContext {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const projectId = one(params.projectId);
  const columnId = one(params.columnId);
  const due = Number(one(params.dueMs));
  return {
    ...(projectId ? { projectId } : {}),
    ...(projectId && columnId ? { columnId } : {}),
    ...(Number.isFinite(due) && one(params.dueMs) ? { dueMs: due } : {}),
  };
}
