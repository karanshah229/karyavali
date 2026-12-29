/**
 * Write contracts: the exact documents and update payloads the app writes to
 * Firestore. Pure functions, no Firebase imports.
 *
 * Timestamps: every builder takes `now`, the value to store for "server
 * time". The app passes `serverTimestamp()`; tests pass anything. When it is
 * omitted, the `SERVER_TIME` marker is used and the app can swap it with
 * `replaceServerTime(doc, serverTimestamp())`.
 *
 * Rules the app must follow (enforced by firestore.rules):
 * - Tasks are written with `update`, never a full `set`, after creation.
 * - Every payload carries `lastModifiedBy` (= caller's pid) and `updatedAt`.
 * - Deleting is a soft delete (`softDeleteTask`); there is no hard delete.
 * - Derived fields (`responsibleIds`, `ancestorIds`, `statusCategory`,
 *   `number`) are also maintained by onTaskWrite; the builders set them
 *   correctly so the UI is right while offline.
 */
import { computeResponsibleIds, defaultColumns, inheritedField } from './task';
import {
  isWaitingForApproval,
  mayFinish,
  projectApproverField,
  type ProjectForApprover,
  type TaskForApprover,
} from './approver';
import { defaultCompletionMode, isTaskComplete } from './completion';
import { lacksPhoto, mayFinishWithoutPhoto } from './photos';
import { keyBetween } from './ordering';
import { isYmdKey } from './dates';
import type { Locale } from './locale';
import type {
  ChecklistItem,
  Column,
  CompletionMode,
  DefaultAssignee,
  Member,
  PersonId,
  PinDoc,
  PinKind,
  Priority,
  Project,
  StatusCategory,
  Tag,
  Task,
  TaskId,
} from './types';
import { PRIORITIES } from './types';
import {
  ContractError,
  canChangeColumnCategory,
  canDeleteColumn,
  ensure,
  findColumn,
  LIMITS,
  sortColumns,
  validateChecklistText,
  validateColumns,
  validateProjectDescription,
  validateProjectKey,
  validateProjectName,
  validateStatusName,
  validateTagName,
  validateTaskDescription,
  validateTaskTitle,
} from './validation';

/** Placeholder for "server time" when no `now` is passed. Replace before writing. */
export const SERVER_TIME = Object.freeze({ __karyavaliServerTime: true as const });
export type ServerTimeMarker = typeof SERVER_TIME;

/** Deep-copy `value`, replacing every SERVER_TIME marker with `now`. */
export function replaceServerTime<T>(value: T, now: unknown): T {
  if (value === SERVER_TIME) return now as T;
  if (Array.isArray(value)) return value.map((v: unknown) => replaceServerTime(v, now)) as T;
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value) as unknown;
    if (proto !== Object.prototype && proto !== null) return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = replaceServerTime(v, now);
    return out as T;
  }
  return value;
}

/** An update payload: Firestore field paths (dots allowed) to values. */
export type Patch<TS> = Record<string, unknown> & { lastModifiedBy: PersonId; updatedAt: TS };

/** Add `lastModifiedBy` and `updatedAt` to an update payload (used by every contract module). */
export function stampPatch<TS>(
  actorId: PersonId,
  now: TS,
  fields: Record<string, unknown>,
): Patch<TS> {
  if (typeof actorId !== 'string' || actorId.length === 0)
    throw new ContractError('required', 'lastModifiedBy');
  return { ...fields, lastModifiedBy: actorId, updatedAt: now };
}

/** `now`, or the SERVER_TIME marker when it is omitted. */
export function serverTimeOr<TS>(now: TS | undefined): TS {
  return (now === undefined ? SERVER_TIME : now) as TS;
}
const stamp = stampPatch;
const nowOr = serverTimeOr;

// ---------------------------------------------------------------- projects

export interface NewProjectInput {
  name: string;
  key: string;
  ownerId: PersonId;
  description?: string | null;
  color?: string | null;
  avatar?: string | null;
  defaultCompletionMode?: CompletionMode;
  /** Keys of the caller's other projects (A18: unique among your projects). */
  keysInUse?: readonly string[];
  /** Creator's app language: names the default statuses (D16). English when missing. */
  locale?: Locale;
}

export interface NewProjectDocs<TS> {
  project: Project<TS>;
  /** projects/{id}/members/{ownerId}; write in the same batch as `project`. */
  ownerMember: Member<TS>;
}

/**
 * A new project with default Statuses (To do / In progress / Done) and its owner's
 * member doc. Write both in one batch:
 * `batch.set(projectRef, project); batch.set(memberRef(ownerId), ownerMember)`.
 * Ids `personal_*` are reserved.
 */
export function buildNewProject<TS = ServerTimeMarker>(
  input: NewProjectInput,
  now?: TS,
): NewProjectDocs<TS> {
  const t = nowOr(now);
  ensure(validateProjectName(input.name), 'name');
  ensure(validateProjectKey(input.key, input.keysInUse ?? []), 'key');
  ensure(validateProjectDescription(input.description), 'description');
  if (!input.ownerId) throw new ContractError('required', 'ownerId');
  const project: Project<TS> = {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    color: input.color ?? null,
    avatar: input.avatar ?? null,
    key: input.key,
    nextNumber: 1,
    ownerId: input.ownerId,
    memberIds: [input.ownerId],
    columns: defaultColumns(input.locale),
    tags: {},
    defaultCompletionMode: defaultCompletionMode(input.defaultCompletionMode),
    archived: false,
    createdAt: t,
    updatedAt: t,
    lastModifiedBy: input.ownerId,
  };
  const ownerMember: Member<TS> = {
    role: 'owner',
    state: 'active',
    addedBy: input.ownerId,
    addedAt: t,
    via: 'creator',
  };
  return { project, ownerMember };
}

export interface ProjectSettingsChanges {
  name?: string;
  description?: string | null;
  color?: string | null;
  avatar?: string | null;
  key?: string;
  defaultCompletionMode?: CompletionMode;
  /**
   * KD-41: `'creator'`, a personId (rules check it is in `memberIds`) or null for none.
   */
  defaultAssignee?: DefaultAssignee | null;
  /** KD-94: a personId, `NO_APPROVER`, or null for "Same as my account". */
  approver?: PersonId | null;
  /** Other projects' keys, checked when `key` changes. */
  keysInUse?: readonly string[];
}

/** Owner-only settings update (J5). */
export function updateProjectSettings<TS = ServerTimeMarker>(
  actorId: PersonId,
  changes: ProjectSettingsChanges,
  now?: TS,
): Patch<TS> {
  const fields: Record<string, unknown> = {};
  if (changes.name !== undefined) {
    ensure(validateProjectName(changes.name), 'name');
    fields.name = changes.name.trim();
  }
  if (changes.description !== undefined) {
    ensure(validateProjectDescription(changes.description), 'description');
    fields.description = changes.description?.trim() || null;
  }
  if (changes.color !== undefined) fields.color = changes.color;
  if (changes.avatar !== undefined) fields.avatar = changes.avatar;
  if (changes.key !== undefined) {
    ensure(validateProjectKey(changes.key, changes.keysInUse ?? []), 'key');
    fields.key = changes.key;
  }
  if (changes.defaultCompletionMode !== undefined)
    fields.defaultCompletionMode = defaultCompletionMode(changes.defaultCompletionMode);
  if (changes.defaultAssignee !== undefined) {
    const value = changes.defaultAssignee;
    // A document id: 1–128 characters, no slash (rules then check it is one of the people).
    if (value !== null && (typeof value !== 'string' || !/^[^/]{1,128}$/.test(value)))
      throw new ContractError('required', 'defaultAssignee');
    fields.defaultAssignee = value;
  }
  if (changes.approver !== undefined) Object.assign(fields, projectApproverField(changes.approver));
  return stamp(actorId, nowOr(now), fields);
}

/** Archive / unarchive a project (owner). */
export function setProjectArchived<TS = ServerTimeMarker>(
  actorId: PersonId,
  archived: boolean,
  now?: TS,
): Patch<TS> {
  return stamp(actorId, nowOr(now), { archived });
}

type ProjectColumns = Pick<Project<unknown>, 'columns'>;

function columnsPatch<TS>(actorId: PersonId, columns: Column[], now: TS | undefined): Patch<TS> {
  ensure(validateColumns(columns), 'columns');
  return stamp(actorId, nowOr(now), { columns });
}

/**
 * Add a Status after `afterColumnId` (or at the end; `first: true` puts it first). `id` is
 * client-generated.
 */
export function addColumn<TS = ServerTimeMarker>(
  project: ProjectColumns,
  column: { id: string; name: string; category: StatusCategory; first?: boolean },
  actorId: PersonId,
  afterColumnId?: string | null,
  now?: TS,
): Patch<TS> {
  ensure(validateStatusName(column.name), 'name');
  const sorted = sortColumns(project.columns);
  if (sorted.some((c) => c.id === column.id)) throw new ContractError('duplicate_id', 'id');
  let index = sorted.length - 1;
  if (column.first) index = -1;
  else if (afterColumnId != null) {
    index = sorted.findIndex((c) => c.id === afterColumnId);
    if (index < 0) throw new ContractError('unknown_column', 'afterColumnId');
  }
  const before = sorted[index]?.order ?? null;
  const after = sorted[index + 1]?.order ?? null;
  const added: Column = {
    id: column.id,
    name: column.name.trim(),
    category: column.category,
    order: keyBetween(before, after),
  };
  return columnsPatch(actorId, [...sorted, added], now);
}

/**
 * Rename a Status, change its type and/or its place (J7). `afterColumnId`: undefined keeps the
 * place, null puts it first, an id puts it right after that Status. Moving never changes a type.
 */
export function updateColumn<TS = ServerTimeMarker>(
  project: ProjectColumns,
  columnId: string,
  changes: { name?: string; category?: StatusCategory; afterColumnId?: string | null },
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!findColumn(project.columns, columnId)) throw new ContractError('unknown_column', 'columnId');
  if (changes.name !== undefined) ensure(validateStatusName(changes.name), 'name');
  if (changes.category !== undefined)
    ensure(canChangeColumnCategory(project.columns, columnId, changes.category), 'category');
  let columns = sortColumns(project.columns).map((c) =>
    c.id === columnId
      ? {
          ...c,
          ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
          ...(changes.category !== undefined ? { category: changes.category } : {}),
        }
      : c,
  );
  const after = changes.afterColumnId;
  if (after !== undefined && after !== columnId) {
    const rest = columns.filter((c) => c.id !== columnId);
    const index = after === null ? -1 : rest.findIndex((c) => c.id === after);
    if (after !== null && index < 0) throw new ContractError('unknown_column', 'afterColumnId');
    const current = columns.findIndex((c) => c.id === columnId);
    // Already there: keep the order key as it is.
    if (current !== index + 1) {
      const order = keyBetween(rest[index]?.order ?? null, rest[index + 1]?.order ?? null);
      columns = sortColumns(columns.map((c) => (c.id === columnId ? { ...c, order } : c)));
    }
  }
  return columnsPatch(actorId, columns, now);
}

/**
 * Move a Status one place left or right ("Move left" / "Move right").
 * Note: changing a Status's type does not rewrite its tasks' statusCategory
 * on the client; onTaskWrite fixes any task touched later, and the board reads
 * the type from the column.
 */
export function moveColumn<TS = ServerTimeMarker>(
  project: ProjectColumns,
  columnId: string,
  direction: 'left' | 'right',
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const sorted = sortColumns(project.columns);
  const i = sorted.findIndex((c) => c.id === columnId);
  if (i < 0) throw new ContractError('unknown_column', 'columnId');
  const j = direction === 'left' ? i - 1 : i + 1;
  if (j < 0 || j >= sorted.length) return columnsPatch(actorId, sorted, now);
  const target = sorted[j] as Column;
  const beyond = sorted[direction === 'left' ? j - 1 : j + 1];
  const order =
    direction === 'left'
      ? keyBetween(beyond?.order ?? null, target.order)
      : keyBetween(target.order, beyond?.order ?? null);
  const columns = sorted.map((c) => (c.id === columnId ? { ...c, order } : c));
  return columnsPatch(actorId, sortColumns(columns), now);
}

/**
 * Delete a Status and move its tasks to `moveToColumnId` (J6 "Delete and move").
 *
 * Contract: the client writes ONLY this project update (new `columns` plus
 * `columnMoves: {deletedId: moveToId}`). It does not move the tasks itself.
 * The onProjectWrite Function moves every task still in the deleted column
 * (live, archived and deleted ones) to the target, records the move in each
 * task's History as done by the owner, keeps the deleted Status's name in
 * `deletedColumns`, and clears `columnMoves`. Tasks written into the deleted
 * column later (stale offline phones) are redirected the same way.
 */
export function deleteColumn<TS = ServerTimeMarker>(
  project: ProjectColumns,
  columnId: string,
  moveToColumnId: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  ensure(canDeleteColumn(project.columns, columnId), 'columnId');
  if (moveToColumnId === columnId) throw new ContractError('same_column', 'moveToColumnId');
  if (!findColumn(project.columns, moveToColumnId))
    throw new ContractError('unknown_column', 'moveToColumnId');
  const columns = sortColumns(project.columns).filter((c) => c.id !== columnId);
  const patch = columnsPatch(actorId, columns, now);
  patch.columnMoves = { [columnId]: moveToColumnId };
  return patch;
}

/** Default target when deleting a Status: the previous Status in board order, else the next. */
export function defaultMoveTarget(project: ProjectColumns, columnId: string): string | null {
  const sorted = sortColumns(project.columns);
  const i = sorted.findIndex((c) => c.id === columnId);
  if (i < 0) return null;
  return (sorted[i - 1] ?? sorted[i + 1])?.id ?? null;
}

type ProjectTags = Pick<Project<unknown>, 'tags'>;

/** Create or update a tag (J8, T7). `tagId` is client-generated for new tags. */
export function upsertTag<TS = ServerTimeMarker>(
  project: ProjectTags,
  tagId: string,
  tag: Tag,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!tagId) throw new ContractError('required', 'tagId');
  ensure(validateTagName(tag.name), 'name');
  if (!(tagId in project.tags) && Object.keys(project.tags).length >= LIMITS.maxTags)
    throw new ContractError('too_many', 'tags');
  return stamp(actorId, nowOr(now), {
    [`tags.${tagId}`]: { name: tag.name.trim(), color: tag.color },
  });
}

/**
 * Delete a tag. The client writes only this; onProjectWrite removes the tag
 * from every task (History: "removed the tag X", by the owner) and keeps its
 * name in `deletedTags`. The `tags` map is rewritten whole because a field
 * delete needs a Firestore sentinel.
 */
export function deleteTag<TS = ServerTimeMarker>(
  project: ProjectTags,
  tagId: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const tags = { ...project.tags };
  delete tags[tagId];
  return stamp(actorId, nowOr(now), { tags });
}

// ---------------------------------------------------------------- tasks

type ProjectForTask = Pick<Project<unknown>, 'columns'> &
  Partial<Pick<Project<unknown>, 'defaultCompletionMode'>> &
  ProjectForApprover;

export interface NewTaskInput<TS> {
  project: ProjectForTask;
  title: string;
  /** Status id; must exist in `project.columns`. */
  columnId: string;
  /** Order key within the column (keyBetween(last, null) to append). */
  order: string;
  creatorId: PersonId;
  description?: string;
  priority?: Priority | null;
  tagIds?: readonly string[];
  assigneeIds?: readonly PersonId[];
  dueAt?: TS | null;
  dueHasTime?: boolean;
  /** Floating day of a date-only due date (E60; `dueAt` = dateOnlyInstantMs(dueDate)). */
  dueDate?: string | null;
  startAt?: TS | null;
  startHasTime?: boolean;
  startDate?: string | null;
  checklist?: readonly ChecklistItem[];
  completionMode?: CompletionMode;
  /** For a subtask: the parent's id, ancestorIds and people (they may see the subtask, KD-77). */
  parent?: {
    id: TaskId;
    ancestorIds?: readonly TaskId[] | null;
    assigneeIds?: readonly PersonId[] | null;
    inheritedIds?: readonly PersonId[] | null;
  } | null;
}

/** dueDate/startDate to store: the given floating day for a date-only value, else null. */
function floatingInput(
  at: unknown,
  hasTime: boolean | undefined,
  day: string | null | undefined,
): string | null {
  if (at == null || hasTime === true || day == null) return null;
  if (!isYmdKey(day)) throw new ContractError('invalid', 'dueDate');
  return day;
}

function columnOrThrow(project: ProjectForTask, columnId: string): Column {
  const col = findColumn(project.columns, columnId);
  if (!col) throw new ContractError('unknown_column', 'columnId');
  return col;
}

function checkPriority(priority: unknown): Priority | null {
  if (priority == null) return null;
  if (!(PRIORITIES as readonly unknown[]).includes(priority))
    throw new ContractError('invalid', 'priority');
  return priority as Priority;
}

function uniqueIds(ids: readonly string[] | undefined, max: number, field: string): string[] {
  const out = [...new Set((ids ?? []).filter((v) => typeof v === 'string' && v))];
  if (out.length > max) throw new ContractError('too_many', field);
  return out;
}

/**
 * A complete new task document (create with `setDoc` on a client-generated
 * id). `number` is left out: the Function assigns it ("Pending" until then).
 */
export function buildNewTask<TS = ServerTimeMarker>(input: NewTaskInput<TS>, now?: TS): Task<TS> {
  const t = nowOr(now);
  ensure(validateTaskTitle(input.title), 'title');
  ensure(validateTaskDescription(input.description), 'description');
  if (!input.creatorId) throw new ContractError('required', 'creatorId');
  if (typeof input.order !== 'string' || !input.order) throw new ContractError('required', 'order');
  let column = columnOrThrow(input.project, input.columnId);
  // KD-94: only the approver adds a task straight into Done.
  if (column.category === 'done' && !mayFinish(null, input.project, input.creatorId)) {
    const open = sortColumns(input.project.columns).find((c) => c.category === 'open');
    if (!open) throw new ContractError('no_open_status', 'columns');
    column = open;
  }
  const assigneeIds = uniqueIds(input.assigneeIds, LIMITS.maxAssignees, 'assigneeIds');
  const checklist = (input.checklist ?? []).map((item) => {
    ensure(validateChecklistText(item.text), 'checklist');
    return { id: item.id, text: item.text.trim(), done: item.done };
  });
  if (checklist.length > LIMITS.maxChecklistItems) throw new ContractError('too_many', 'checklist');
  const parent = input.parent ?? null;
  return {
    kind: 'task',
    title: input.title.trim(),
    description: input.description ?? '',
    columnId: column.id,
    statusCategory: column.category,
    order: input.order,
    priority: checkPriority(input.priority),
    tagIds: uniqueIds(input.tagIds, LIMITS.maxTagsPerTask, 'tagIds'),
    assigneeIds,
    responsibleIds: computeResponsibleIds(assigneeIds, input.creatorId),
    completion: {
      mode: input.completionMode ?? defaultCompletionMode(input.project.defaultCompletionMode),
      doneBy: column.category === 'done' ? { [input.creatorId]: t } : {},
    },
    creatorId: input.creatorId,
    startAt: input.startAt ?? null,
    startHasTime: input.startAt != null && input.startHasTime === true,
    startDate: floatingInput(input.startAt, input.startHasTime, input.startDate),
    dueAt: input.dueAt ?? null,
    dueHasTime: input.dueAt != null && input.dueHasTime === true,
    dueDate: floatingInput(input.dueAt, input.dueHasTime, input.dueDate),
    parentId: parent ? parent.id : null,
    ancestorIds: parent ? [...(parent.ancestorIds ?? []), parent.id] : [],
    ...inheritedField(parent),
    checklist,
    archived: false,
    deletedAt: null,
    createdAt: t,
    updatedAt: t,
    lastModifiedBy: input.creatorId,
  };
}

export interface TaskEdits<TS> {
  title?: string;
  description?: string;
  priority?: Priority | null;
  tagIds?: readonly string[];
  dueAt?: TS | null;
  dueHasTime?: boolean;
  /** Floating day of a date-only due date (E60). */
  dueDate?: string | null;
  startAt?: TS | null;
  startHasTime?: boolean;
  startDate?: string | null;
  completionMode?: CompletionMode;
  /**
   * M3: the task repeats. Removing its due date (`dueAt: null`) then also
   * stops the repeat (`recurrence: null`; 12A.14).
   */
  repeating?: boolean;
}

/** Field edits from task detail / pickers (T3, T5–T7, T9). Only the given fields are written. */
export function editTask<TS = ServerTimeMarker>(
  actorId: PersonId,
  edits: TaskEdits<TS>,
  now?: TS,
): Patch<TS> {
  const f: Record<string, unknown> = {};
  if (edits.title !== undefined) {
    ensure(validateTaskTitle(edits.title), 'title');
    f.title = edits.title.trim();
  }
  if (edits.description !== undefined) {
    ensure(validateTaskDescription(edits.description), 'description');
    f.description = edits.description;
  }
  if (edits.priority !== undefined) f.priority = checkPriority(edits.priority);
  if (edits.tagIds !== undefined)
    f.tagIds = uniqueIds(edits.tagIds, LIMITS.maxTagsPerTask, 'tagIds');
  if (edits.dueAt !== undefined) {
    f.dueAt = edits.dueAt;
    f.dueHasTime = edits.dueAt !== null && edits.dueHasTime === true;
    f.dueDate = floatingInput(edits.dueAt, edits.dueHasTime, edits.dueDate);
    if (edits.dueAt === null && edits.repeating) f.recurrence = null;
  } else if (edits.dueHasTime !== undefined) f.dueHasTime = edits.dueHasTime;
  if (edits.startAt !== undefined) {
    f.startAt = edits.startAt;
    f.startHasTime = edits.startAt !== null && edits.startHasTime === true;
    f.startDate = floatingInput(edits.startAt, edits.startHasTime, edits.startDate);
  } else if (edits.startHasTime !== undefined) f.startHasTime = edits.startHasTime;
  if (edits.completionMode !== undefined) f['completion.mode'] = edits.completionMode;
  return stamp(actorId, nowOr(now), f);
}

type TaskForMove<TS> = Pick<Task<TS>, 'statusCategory' | 'completion' | 'assigneeIds'> &
  TaskForApprover;

export interface MoveTaskInput<TS> {
  project: ProjectForTask;
  task: TaskForMove<TS>;
  columnId: string;
  /** New order key in the target column. */
  order: string;
  actorId: PersonId;
  /**
   * Task-only assignees (not editors) may change only their own completion
   * entry; set true for them so leaving Done removes just their entry.
   */
  onlyOwnCompletion?: boolean;
}

/**
 * Move to another Status (drag, "Move to…", status picker) or reorder in the
 * same Status. Writes columnId, statusCategory, order, and keeps completion in
 * step: entering a Done status marks the actor done; leaving Done clears
 * completion (or only the actor's entry with `onlyOwnCompletion`).
 *
 * KD-94: for someone who is not its approver, moving a task into Done only marks their part done:
 * it stays where it is and waits. When the approver moves a waiting task, that is the approval, so
 * no part of theirs is added.
 */
export function moveTask<TS = ServerTimeMarker>(input: MoveTaskInput<TS>, now?: TS): Patch<TS> {
  const t = nowOr(now);
  const column = columnOrThrow(input.project, input.columnId);
  if (typeof input.order !== 'string' || !input.order) throw new ContractError('required', 'order');
  const f: Record<string, unknown> = {
    columnId: column.id,
    statusCategory: column.category,
    order: input.order,
  };
  const photos = input.task.completion.photos ?? {};
  const wasDone = input.task.statusCategory === 'done';
  const isDone = column.category === 'done';
  if (!wasDone && isDone) checkPhoto(input);
  if (!wasDone && isDone && !mayFinish(input.task, input.project, input.actorId))
    return stamp(input.actorId, t, { [`completion.doneBy.${input.actorId}`]: t });
  if (!wasDone && isDone && !isWaitingForApproval(input.task, input.project))
    f[`completion.doneBy.${input.actorId}`] = t;
  if (wasDone && !isDone) {
    if (input.onlyOwnCompletion) {
      const doneBy = { ...input.task.completion.doneBy };
      delete doneBy[input.actorId];
      f['completion.doneBy'] = doneBy;
      if (input.actorId in photos) f['completion.photos'] = without(photos, input.actorId);
    } else {
      f['completion.doneBy'] = {};
      if (Object.keys(photos).length > 0) f['completion.photos'] = {};
    }
  }
  return stamp(input.actorId, t, f);
}

/** KD-91: they finish with a photo (`finishWithPhoto`); only who decides may go without. */
function checkPhoto(input: Pick<CompleteTaskInput<unknown>, 'task' | 'project' | 'actorId'>): void {
  if (
    lacksPhoto(input.task, input.project) &&
    !mayFinishWithoutPhoto(input.task, input.project, input.actorId)
  )
    throw new ContractError('not_allowed', 'photos');
}

/** KD-91: the photos to finish without this person's. */
export function without(
  photos: Readonly<Record<PersonId, string>>,
  personId: PersonId,
): Record<PersonId, string> {
  const rest = { ...photos };
  delete rest[personId];
  return rest;
}

/** Reorder within the same Status (no History entry). */
export function reorderTask<TS = ServerTimeMarker>(
  actorId: PersonId,
  order: string,
  now?: TS,
): Patch<TS> {
  if (typeof order !== 'string' || !order) throw new ContractError('required', 'order');
  return stamp(actorId, nowOr(now), { order });
}

export interface CompleteTaskInput<TS> {
  project: ProjectForTask;
  task: TaskForMove<TS>;
  actorId: PersonId;
  /** Order key in the first Done status (append). */
  order: string;
}

/**
 * Completion circle. Marks the actor done; when that completes the task
 * (mode any, or everyone done in mode all) it also moves to the first Done
 * status. Otherwise only the actor's completion is recorded, also when the
 * task has another approver (KD-94), as in `moveTask`.
 */
export function completeTask<TS = ServerTimeMarker>(
  input: CompleteTaskInput<TS>,
  now?: TS,
): Patch<TS> {
  const t = nowOr(now);
  checkPhoto(input);
  const waiting = isWaitingForApproval(input.task, input.project);
  const doneBy = { ...input.task.completion.doneBy, [input.actorId]: t };
  const complete = isTaskComplete(
    { mode: input.task.completion.mode, doneBy },
    input.task.assigneeIds,
  );
  const done = sortColumns(input.project.columns).find((c) => c.category === 'done');
  if (
    complete &&
    done &&
    input.task.statusCategory !== 'done' &&
    mayFinish(input.task, input.project, input.actorId)
  ) {
    return stamp(input.actorId, t, {
      columnId: done.id,
      statusCategory: 'done',
      order: input.order,
      ...(waiting ? {} : { [`completion.doneBy.${input.actorId}`]: t }),
    });
  }
  return stamp(input.actorId, t, { [`completion.doneBy.${input.actorId}`]: t });
}

export interface ReopenTaskInput<TS> {
  project: ProjectForTask;
  task: TaskForMove<TS>;
  actorId: PersonId;
  /** Order key in the first Not started status. */
  order: string;
  onlyOwnCompletion?: boolean;
}

/** Un-tick the completion circle: back to the first Not started status. */
export function reopenTask<TS = ServerTimeMarker>(input: ReopenTaskInput<TS>, now?: TS): Patch<TS> {
  const open = sortColumns(input.project.columns).find((c) => c.category === 'open');
  if (!open) throw new ContractError('no_open_status', 'columns');
  return moveTask(
    {
      project: input.project,
      task: { ...input.task, statusCategory: 'done' },
      columnId: open.id,
      order: input.order,
      actorId: input.actorId,
      ...(input.onlyOwnCompletion !== undefined
        ? { onlyOwnCompletion: input.onlyOwnCompletion }
        : {}),
    },
    now,
  );
}

/** Archive or unarchive a task (A10: any task; archived tasks are read-only in the UI). */
export function setTaskArchived<TS = ServerTimeMarker>(
  actorId: PersonId,
  archived: boolean,
  now?: TS,
): Patch<TS> {
  return stamp(actorId, nowOr(now), { archived });
}

/**
 * Soft delete. Delete only the task itself: onTaskWrite also soft-deletes its
 * descendants (marked `deletedWith`) and restoring the task restores them.
 */
export function softDeleteTask<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  const t = nowOr(now);
  return stamp(actorId, t, { deletedAt: t });
}

/** Restore a soft-deleted task (Owners and Members, J10). */
export function restoreTask<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  return stamp(actorId, nowOr(now), { deletedAt: null, deletedWith: null });
}

/**
 * Make the task a subtask of `parent` (or top level with null). ancestorIds
 * is set for the offline UI; the Function recomputes it, rejects cycles and
 * updates descendants.
 */
export function setTaskParent<TS = ServerTimeMarker>(
  taskId: TaskId,
  parent: { id: TaskId; ancestorIds?: readonly TaskId[] | null } | null,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (parent) {
    if (parent.id === taskId || (parent.ancestorIds ?? []).includes(taskId))
      throw new ContractError('cycle', 'parentId');
  }
  return stamp(actorId, nowOr(now), {
    parentId: parent ? parent.id : null,
    ancestorIds: parent ? [...(parent.ancestorIds ?? []), parent.id] : [],
  });
}

// ---------------------------------------------------------------- checklist

type WithChecklist = { checklist?: readonly ChecklistItem[] | null | undefined };

function checklistPatch<TS>(
  actorId: PersonId,
  checklist: ChecklistItem[],
  now: TS | undefined,
): Patch<TS> {
  if (checklist.length > LIMITS.maxChecklistItems) throw new ContractError('too_many', 'checklist');
  return stamp(actorId, nowOr(now), { checklist });
}

function itemIndex(task: WithChecklist, itemId: string): number {
  const i = (task.checklist ?? []).findIndex((c) => c.id === itemId);
  if (i < 0) throw new ContractError('invalid', 'itemId');
  return i;
}

/** Append (or insert at `index`) a checklist item. `id` is client-generated. */
export function addChecklistItem<TS = ServerTimeMarker>(
  task: WithChecklist,
  item: { id: string; text: string },
  actorId: PersonId,
  index?: number,
  now?: TS,
): Patch<TS> {
  ensure(validateChecklistText(item.text), 'text');
  const list = [...(task.checklist ?? [])];
  if (!item.id || list.some((c) => c.id === item.id)) throw new ContractError('duplicate_id', 'id');
  const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length));
  list.splice(at, 0, { id: item.id, text: item.text.trim(), done: false });
  return checklistPatch(actorId, list, now);
}

/** Tick or untick an item. */
export function setChecklistItemDone<TS = ServerTimeMarker>(
  task: WithChecklist,
  itemId: string,
  done: boolean,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const i = itemIndex(task, itemId);
  const list = (task.checklist ?? []).map((c, j) => (j === i ? { ...c, done } : { ...c }));
  return checklistPatch(actorId, list, now);
}

/** Edit an item's text. */
export function editChecklistItem<TS = ServerTimeMarker>(
  task: WithChecklist,
  itemId: string,
  text: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  ensure(validateChecklistText(text), 'text');
  const i = itemIndex(task, itemId);
  const list = (task.checklist ?? []).map((c, j) =>
    j === i ? { ...c, text: text.trim() } : { ...c },
  );
  return checklistPatch(actorId, list, now);
}

/** Remove an item. */
export function removeChecklistItem<TS = ServerTimeMarker>(
  task: WithChecklist,
  itemId: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const i = itemIndex(task, itemId);
  const list = (task.checklist ?? []).filter((_, j) => j !== i).map((c) => ({ ...c }));
  return checklistPatch(actorId, list, now);
}

/** Move an item to `toIndex` (drag to reorder; not recorded in History). */
export function moveChecklistItem<TS = ServerTimeMarker>(
  task: WithChecklist,
  itemId: string,
  toIndex: number,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const i = itemIndex(task, itemId);
  const list = (task.checklist ?? []).map((c) => ({ ...c }));
  const [item] = list.splice(i, 1);
  list.splice(Math.max(0, Math.min(toIndex, list.length)), 0, item as ChecklistItem);
  return checklistPatch(actorId, list, now);
}

// ---------------------------------------------------------------- pins

/**
 * A pin doc for people/{pid}/pins/{pinId}. Use `pinId(kind, projectId, taskId)`
 * as the id so pinning twice is idempotent.
 */
export function buildPin(input: {
  kind: PinKind;
  projectId: string;
  taskId?: string | null;
  order: string;
}): PinDoc {
  if (!input.projectId) throw new ContractError('required', 'projectId');
  if (input.kind === 'task' && !input.taskId) throw new ContractError('required', 'taskId');
  if (input.kind !== 'task' && input.kind !== 'project') throw new ContractError('invalid', 'kind');
  if (!input.order) throw new ContractError('required', 'order');
  return {
    kind: input.kind,
    projectId: input.projectId,
    taskId: input.kind === 'task' ? (input.taskId as string) : null,
    order: input.order,
  };
}

/** Deterministic pin id: `p_<projectId>` or `t_<projectId>_<taskId>`. */
export function pinId(kind: PinKind, projectId: string, taskId?: string | null): string {
  return kind === 'project' ? `p_${projectId}` : `t_${projectId}_${taskId ?? ''}`;
}
