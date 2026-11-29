/**
 * The task queries the app runs, as plain descriptors. Every shape here has a
 * matching composite index in firestore.indexes.json (and rules tests prove
 * they are allowed). Apply them literally, in this order, e.g.
 *
 *   let q = query(collection(db, `projects/${id}/tasks`));
 *   for (const [f, op, v] of TASK_QUERIES.board.where) q = query(q, where(f, op, v));
 *   for (const [f, dir] of TASK_QUERIES.board.orderBy) q = query(q, orderBy(f, dir));
 *
 * Values marked `PARAM` are substituted by the caller.
 */
export type WhereOp = '==' | '!=' | 'array-contains' | 'in';
export type Direction = 'asc' | 'desc';

/** Placeholder for a caller-supplied value (pid, parent task id). */
export const PARAM = '$param' as const;

export interface QueryShape {
  /** `collection` = projects/{projectId}/tasks; `collectionGroup` = all `tasks`. */
  scope: 'collection' | 'collectionGroup';
  where: readonly (readonly [string, WhereOp, unknown])[];
  orderBy: readonly (readonly [string, Direction])[];
}

export const TASK_QUERIES = {
  /**
   * Board and List views of a project: every live task (subtasks included, so
   * card subtask progress and on-device search work from one listener). The
   * views show `parentId == null` tasks as cards; other sorts (due, priority,
   * created, updated) and filters are applied on the device.
   */
  board: {
    scope: 'collection',
    where: [
      ['archived', '==', false],
      ['deletedAt', '==', null],
    ],
    orderBy: [
      ['columnId', 'asc'],
      ['order', 'asc'],
    ],
  },
  /** J9 Archived tasks (newest first). */
  archived: {
    scope: 'collection',
    where: [
      ['archived', '==', true],
      ['deletedAt', '==', null],
    ],
    orderBy: [['updatedAt', 'desc']],
  },
  /** J10 Deleted tasks (newest first). Includes cascade-deleted subtasks (`deletedWith` set). */
  deleted: {
    scope: 'collection',
    where: [['deletedAt', '!=', null]],
    orderBy: [['deletedAt', 'desc']],
  },
  /** T3 Subtasks of a task (live and archived; filter archived on the device). */
  subtasks: {
    scope: 'collection',
    where: [
      ['parentId', '==', PARAM],
      ['deletedAt', '==', null],
    ],
    orderBy: [['order', 'asc']],
  },
  /** T1 My Tasks, open sections: param = my pid. Due/priority grouping on the device. */
  myTasksOpen: {
    scope: 'collectionGroup',
    where: [
      ['responsibleIds', 'array-contains', PARAM],
      ['archived', '==', false],
      ['deletedAt', '==', null],
      ['statusCategory', 'in', ['open', 'in_progress']],
    ],
    orderBy: [],
  },
  /** T1 "Completed today": done tasks, most recently updated first (limit ~50, filter today on the device). */
  myTasksDone: {
    scope: 'collectionGroup',
    where: [
      ['responsibleIds', 'array-contains', PARAM],
      ['archived', '==', false],
      ['deletedAt', '==', null],
      ['statusCategory', '==', 'done'],
    ],
    orderBy: [['updatedAt', 'desc']],
  },
} as const satisfies Record<string, QueryShape>;

export type TaskQueryName = keyof typeof TASK_QUERIES;
