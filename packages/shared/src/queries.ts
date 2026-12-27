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
  /**
   * T3 subtasks for someone who is assigned but not a member (KD-77): every
   * subtask of a task they can see, because `inheritedIds` names everyone
   * assigned above it. Params: parent task id, then my pid.
   */
  subtasksSharedWithMe: {
    scope: 'collection',
    where: [
      ['parentId', '==', PARAM],
      ['inheritedIds', 'array-contains', PARAM],
      ['deletedAt', '==', null],
    ],
    orderBy: [['order', 'asc']],
  },
  /**
   * The same list as app 0.7.0 and older ask for it: only the subtasks
   * assigned to me. Kept for them (rules test and index).
   */
  subtasksAssignedToMe: {
    scope: 'collection',
    where: [
      ['parentId', '==', PARAM],
      ['assigneeIds', 'array-contains', PARAM],
      ['deletedAt', '==', null],
    ],
    orderBy: [['order', 'asc']],
  },
  /**
   * KD-79, a project I am not a member of (Projects list and its screen): the
   * live tasks assigned to me there…
   */
  projectAssignedToMe: {
    scope: 'collection',
    where: [
      ['assigneeIds', 'array-contains', PARAM],
      ['archived', '==', false],
      ['deletedAt', '==', null],
    ],
    orderBy: [],
  },
  /** …and the live subtasks at any level below them (`inheritedIds`, KD-77). */
  projectBelowMine: {
    scope: 'collection',
    where: [
      ['inheritedIds', 'array-contains', PARAM],
      ['archived', '==', false],
      ['deletedAt', '==', null],
    ],
    orderBy: [],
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
  /**
   * M2 global search and "Assigned to me" across projects: live tasks I am
   * assigned to anywhere, including other people's projects where I only
   * have task-only access. Newest first; page with limit().
   */
  assignedToMe: {
    scope: 'collectionGroup',
    where: [
      ['assigneeIds', 'array-contains', PARAM],
      ['archived', '==', false],
      ['deletedAt', '==', null],
    ],
    orderBy: [['updatedAt', 'desc']],
  },
  /** KD-91 "Waiting for my approval" and the daily summary: param = my pid. Of every project. */
  waitingForMe: {
    scope: 'collectionGroup',
    where: [['waitingFor', '==', PARAM]],
    orderBy: [],
  },
} as const satisfies Record<string, QueryShape>;

export type TaskQueryName = keyof typeof TASK_QUERIES;

/** A query on a task subcollection (comments, links) or the members subcollection. */
export interface SubcollectionQueryShape {
  /** Collection path template; fill with `paths`/COL, e.g. projects/{p}/tasks/{t}/comments. */
  collection: string;
  where: readonly (readonly [string, WhereOp, unknown])[];
  orderBy: readonly (readonly [string, Direction])[];
}

/** M2 queries on subcollections. Single-field orderings: no composite index needed. */
export const SUB_QUERIES = {
  /**
   * T3 Comments: every comment of a task, oldest first, deleted ones
   * included (a deleted comment with replies shows "Comment deleted"). Group
   * with `groupThreads`.
   */
  comments: {
    collection: 'projects/{projectId}/tasks/{taskId}/comments',
    where: [],
    orderBy: [['createdAt', 'asc']],
  },
  /** T3 Relations section: every relation doc; show live ones (`groupRelations`). */
  relations: {
    collection: 'projects/{projectId}/tasks/{taskId}/links',
    where: [],
    orderBy: [],
  },
  /** J12 Members (project members only; task-only people cannot read it). */
  members: {
    collection: 'projects/{projectId}/members',
    where: [],
    orderBy: [],
  },
  /** Project History (membership events), newest first. */
  projectHistory: {
    collection: 'projects/{projectId}/audit',
    where: [],
    orderBy: [['at', 'desc']],
  },
} as const satisfies Record<string, SubcollectionQueryShape>;

/** Project-level queries. */
export const PROJECT_QUERIES = {
  /** My projects (member, any role). */
  mine: {
    collection: 'projects',
    where: [['memberIds', 'array-contains', PARAM]],
    orderBy: [],
  },
  /**
   * Project cards (name, key, colour, Statuses, tags) of every project I can
   * see a task in, including projects where I only have task-only access
   * (ux-spec E13). A single card can also be read with
   * `getDoc(doc(db, paths.projectCard(id)))`.
   */
  cards: {
    collection: 'projectCards',
    where: [['accessIds', 'array-contains', PARAM]],
    orderBy: [],
  },
} as const satisfies Record<string, SubcollectionQueryShape>;

/** M3 queries on subcollections (single-field orderings, no composite index). */
export const M3_SUB_QUERIES = {
  /** T20 entries: live and deleted (show live ones), newest work date first. */
  timeLogs: {
    collection: 'projects/{projectId}/tasks/{taskId}/timeLogs',
    where: [],
    orderBy: [
      ['workDate', 'desc'],
      ['createdAt', 'desc'],
    ],
  },
  /** P9 Groups (my private groups). */
  groups: {
    collection: 'people/{pid}/groups',
    where: [],
    orderBy: [['name', 'asc']],
  },
} as const satisfies Record<string, SubcollectionQueryShape>;
