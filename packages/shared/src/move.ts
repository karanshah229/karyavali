/**
 * Move to project (M3: C11; ux-spec 12A.7 T19, E50, A54, A55). Needs a
 * connection: the app calls the `moveTask` callable (asia-south1).
 *
 * What the callable does, in one step for the task and its whole subtree:
 * - Creates the task under the target project with the SAME task id, status
 *   = first status of the same type there (`mapColumnByCategory`), tags
 *   matched by name ignoring case (`mapTagsByName`; others dropped), a new
 *   short number, `previousShortIds` += the old ID, `movedFrom`. A subtask
 *   moved alone becomes top level (A55).
 * - Copies comments, attachments (and their Storage files), time entries,
 *   relations and History, plus one `moved_project` History entry. Relations
 *   on other tasks are re-pointed; Linked tasks elsewhere follow; pins move.
 * - Leaves a tombstone on the old path: `{movedTo {projectId, taskId},
 *   movedAt, deletedAt}` (+ title, assignees, so old Inbox rows, relation rows
 *   and links still resolve). Tombstones are never edited (rules); a queued
 *   offline write to the old path is refused, and the app re-targets it
 *   through `movedTo` (`resolveMovedTask`) when the person can read the new
 *   task, else shows "Not saved".
 * - Assignees not in the target keep task-only access. Assignees and creator
 *   (except the mover) get an Inbox row `moved_project` (no push).
 */
import { sortColumns } from './validation';
import type { Column, PersonId, ProjectId, Tag, TaskId, TaskSource } from './types';

export interface MoveTaskRequest {
  projectId: ProjectId;
  taskId: TaskId;
  toProjectId: ProjectId;
}

export interface MoveTaskResult {
  projectId: ProjectId;
  taskId: TaskId;
  number: number;
  /** New short ID, e.g. "HOME-13". */
  shortId: string;
  /** Tasks moved (the task and its subtasks). */
  movedCount: number;
  droppedTagNames: string[];
  /** M4: field values the target project has no field for (removed, T19 line). */
  droppedFieldNames?: string[];
}

/** `details.code` of a `failed-precondition` error from moveTask. */
export const MOVE_ERROR_CODES = [
  'not_editor',
  'target_not_editor',
  'same_project',
  'not_found',
  'deleted',
  'archived',
  'linked_task',
  'project_archived',
  'target_archived',
  'moved',
  /** KD-94: it has an approver, and this is neither that person nor the Owner. */
  'needs_approver',
  /** KD-91: it needs a photo, and this is neither its creator nor the Owner. */
  'needs_photo',
] as const;
export type MoveErrorCode = (typeof MOVE_ERROR_CODES)[number];

/** Where a task lands in the target: the first status of the same type, else the first Not started. */
export function mapColumnByCategory(
  targetColumns: readonly Column[],
  category: string | null | undefined,
): Column | null {
  const sorted = sortColumns(targetColumns);
  return (
    sorted.find((c) => c.category === category) ??
    sorted.find((c) => c.category === 'open') ??
    sorted[0] ??
    null
  );
}

/**
 * Map tags to the target project by name (ignoring case). Returns the target
 * tag ids and the names of tags the target doesn't have (they are removed).
 */
export function mapTagsByName(
  tagIds: readonly string[],
  sourceTags: Record<string, Tag> | null | undefined,
  targetTags: Record<string, Tag> | null | undefined,
): { tagIds: string[]; droppedTagNames: string[] } {
  const byName = new Map<string, string>();
  for (const [id, t] of Object.entries(targetTags ?? {}))
    if (t && typeof t.name === 'string') byName.set(t.name.trim().toLowerCase(), id);
  const out: string[] = [];
  const dropped: string[] = [];
  for (const id of tagIds) {
    const name = sourceTags?.[id]?.name;
    const hit = typeof name === 'string' ? byName.get(name.trim().toLowerCase()) : undefined;
    if (hit) {
      if (!out.includes(hit)) out.push(hit);
    } else if (typeof name === 'string') dropped.push(name);
  }
  return { tagIds: out, droppedTagNames: dropped };
}

/** The T19 alert lines that apply (the app renders the strings). */
export function moveConfirmation(input: {
  task: {
    tagIds?: readonly string[];
    assigneeIds?: readonly PersonId[];
    statusCategory: string;
    parentId?: string | null;
    mirrorCount?: number;
  };
  sourceTags: Record<string, Tag>;
  target: { columns: readonly Column[]; tags: Record<string, Tag>; memberIds: readonly PersonId[] };
  subtaskCount: number;
}): {
  statusName: string | null;
  subtaskCount: number;
  becomesTopLevel: boolean;
  droppedTagNames: string[];
  assigneesNotInTarget: PersonId[];
  keepsLinkedTasks: boolean;
} {
  const col = mapColumnByCategory(input.target.columns, input.task.statusCategory);
  return {
    statusName: col?.name ?? null,
    subtaskCount: input.subtaskCount,
    becomesTopLevel: !!input.task.parentId,
    droppedTagNames: mapTagsByName(input.task.tagIds ?? [], input.sourceTags, input.target.tags)
      .droppedTagNames,
    assigneesNotInTarget: (input.task.assigneeIds ?? []).filter(
      (id) => !input.target.memberIds.includes(id),
    ),
    keepsLinkedTasks: (input.task.mirrorCount ?? 0) > 0,
  };
}

/** Where a tombstone points (old Inbox rows, relation rows, open T3 screens), or null. */
export function resolveMovedTask(
  task: { movedTo?: TaskSource | null } | null | undefined,
): TaskSource | null {
  const m = task?.movedTo;
  return m && typeof m.projectId === 'string' && typeof m.taskId === 'string' ? m : null;
}

/** Does Search's "Go to {ID}" match this task (current or old ID)? */
export function matchesShortId(
  task: { previousShortIds?: readonly string[] | null },
  currentShortId: string | null,
  query: string,
): boolean {
  const q = query.trim().toUpperCase();
  if (!q) return false;
  if (currentShortId && currentShortId.toUpperCase() === q) return true;
  return (task.previousShortIds ?? []).some((id) => id.toUpperCase() === q);
}
