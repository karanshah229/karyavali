import NetInfo from '@react-native-community/netinfo';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from '@react-native-firebase/firestore';

import * as C from '@karyavali/shared';
import {
  COL,
  paths,
  type ChecklistItem,
  type CompletionMode,
  type Priority,
  type StatusCategory,
  type Tag,
} from '@karyavali/shared';

import { getLocale } from '@/i18n/locale';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { orderAtEnd } from './board';
import { dateWrite } from './dates';
import { appendOrder } from './new-task-order';
import { commit } from './write';

import type { Pin, ProjectDoc, TaskDoc } from './types';

/**
 * Write API on top of the backend's write contracts (`@karyavali/shared` contracts.ts). Rules:
 * - documents and patches come from the shared builders, with `now = serverTimestamp()`;
 * - create = `setDoc` on a client-generated id; every later change = `updateDoc` with the patch
 *   (dotted paths go straight to updateDoc);
 * - server-side follow-ups are not repeated here: deleting a Status writes only the project patch
 *   (a Function moves its tasks), deleting a tag only the project patch (a Function strips it from
 *   tasks), soft delete only the task itself (a Function cascades to subtasks);
 * - nothing is awaited: `commit()` queues the write, counts it as pending and records a rejection.
 *
 * Builders throw `ContractError` on invalid input (empty title, bad key, last Done status…).
 * Screens validate first with the shared validators, so a throw here is a programming error.
 */

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const now = (): FieldValue => serverTimestamp();
const ref = (path: string) => doc(db(), path);

/** A new document id, generated offline. `path` is a collection path. */
export function newId(path: string): string {
  return doc(collection(db(), path)).id;
}

/** Short random id for embedded items (statuses, tags, checklist items). */
export function shortId(): string {
  return newId(COL.projects).slice(0, 12);
}

/** Firestore timestamp from epoch millis (null stays null, undefined stays undefined). */
export function ts(ms: number | null | undefined): Timestamp | null | undefined {
  if (ms === undefined) return undefined;
  return ms === null ? null : Timestamp.fromMillis(ms);
}

function update(path: string, patch: DocumentData, label: string, ids: Ids = {}) {
  commit(updateDoc(ref(path), patch), { label, ...ids });
}

type Ids = { projectId?: string; taskId?: string | null };

// ---------- projects (J2, J5, J11) ----------

export type NewProjectFields = {
  name: string;
  key: string;
  description?: string | null;
  /** Colour token name (TAG_NAMES or a brand shade). */
  color?: string | null;
  /** Emoji, or null for letters. */
  avatar?: string | null;
  /** Keys of my other projects (unique among your projects, A18). */
  keysInUse?: readonly string[];
};

/** Creates a project (default statuses) and the owner's member doc in one batch. Returns its id. */
export function createProject(input: NewProjectFields): string {
  const pid = requirePid();
  const projectId = newId(COL.projects);
  const { project, ownerMember } = C.buildNewProject(
    { ...input, ownerId: pid, locale: getLocale() },
    now(),
  );
  const batch = writeBatch(db());
  batch.set(ref(paths.project(projectId)), project as DocumentData);
  batch.set(ref(paths.member(projectId, pid)), ownerMember as DocumentData);
  commit(batch.commit(), { label: 'Create project', projectId });
  return projectId;
}

/** Settings edit (J5): name, description, colour, avatar, key, default completion. */
export function updateProject(projectId: string, changes: C.ProjectSettingsChanges) {
  update(
    paths.project(projectId),
    C.updateProjectSettings(requirePid(), changes, now()),
    'Edit project',
    { projectId },
  );
}

export function archiveProject(projectId: string) {
  update(paths.project(projectId), C.setProjectArchived(requirePid(), true, now()), 'Archive', {
    projectId,
  });
}

export function unarchiveProject(projectId: string) {
  update(paths.project(projectId), C.setProjectArchived(requirePid(), false, now()), 'Unarchive', {
    projectId,
  });
}

// ---------- statuses (J6, J7, column menu) ----------

type ProjectCols = Pick<ProjectDoc, 'id' | 'columns'>;

/** Adds a status after `afterId` (end when omitted). Returns its id. */
export function addColumn(
  project: ProjectCols,
  input: { name: string; category: StatusCategory; first?: boolean },
  afterId?: string | null,
): string {
  const id = shortId();
  update(
    paths.project(project.id),
    C.addColumn(project, { id, ...input }, requirePid(), afterId ?? null, now()),
    'Add status',
    { projectId: project.id },
  );
  return id;
}

/** Rename a status, change its type and/or its place (`afterColumnId`: null = first). */
export function updateColumn(
  project: ProjectCols,
  columnId: string,
  changes: { name?: string; category?: StatusCategory; afterColumnId?: string | null },
) {
  update(
    paths.project(project.id),
    C.updateColumn(project, columnId, changes, requirePid(), now()),
    'Edit status',
    { projectId: project.id },
  );
}

/** "Move left" / "Move right". */
export function moveColumn(project: ProjectCols, columnId: string, direction: 'left' | 'right') {
  update(
    paths.project(project.id),
    C.moveColumn(project, columnId, direction, requirePid(), now()),
    'Move status',
    { projectId: project.id },
  );
}

/** Deletes a status; a Function moves its tasks to `moveToColumnId` (J6 "Delete and move"). */
export function deleteColumn(project: ProjectCols, columnId: string, moveToColumnId: string) {
  update(
    paths.project(project.id),
    C.deleteColumn(project, columnId, moveToColumnId, requirePid(), now()),
    'Delete status',
    { projectId: project.id },
  );
}

// ---------- tags (J8, T7) ----------

type ProjectTags = Pick<ProjectDoc, 'id' | 'tags'>;

/** Creates a tag (`color` is a TAG_NAMES value). Returns its id. */
export function createTag(project: ProjectTags, tag: Tag): string {
  const tagId = shortId();
  update(
    paths.project(project.id),
    C.upsertTag(project, tagId, tag, requirePid(), now()),
    'Create tag',
    { projectId: project.id },
  );
  return tagId;
}

export function updateTag(project: ProjectTags, tagId: string, tag: Tag) {
  update(
    paths.project(project.id),
    C.upsertTag(project, tagId, tag, requirePid(), now()),
    'Edit tag',
    { projectId: project.id },
  );
}

/** Deletes a tag; a Function removes it from every task. */
export function deleteTag(project: ProjectTags, tagId: string) {
  update(
    paths.project(project.id),
    C.deleteTag(project, tagId, requirePid(), now()),
    'Delete tag',
    { projectId: project.id },
  );
}

// ---------- tasks ----------

/** With what names the approver (KD-94). */
type ProjectForTask = Pick<
  ProjectDoc,
  | 'id'
  | 'columns'
  | 'defaultCompletionMode'
  | 'approver'
  | 'ownerApprover'
  | 'cannotApprove'
  | 'ownerId'
  | 'memberIds'
>;
type TaskForMove = Pick<
  TaskDoc,
  | 'id'
  | 'kind'
  | 'columnId'
  | 'statusCategory'
  | 'completion'
  | 'assigneeIds'
  | 'inheritedIds'
  | 'creatorId'
  | 'approver'
  | 'needsPhoto'
>;

/** What a new subtask takes from the task above it: its place, and who may see it (KD-77). */
type SubtaskParent = Pick<TaskDoc, 'id' | 'ancestorIds' | 'assigneeIds' | 'inheritedIds'>;

export type NewTaskFields = {
  project: ProjectForTask;
  title: string;
  columnId: string;
  /** Fractional order at the end (orderAtEnd); moved on if that place was just given out. */
  order: string;
  description?: string;
  priority?: Priority | null;
  tagIds?: readonly string[];
  /** Epoch millis. */
  dueAt?: number | null;
  dueHasTime?: boolean;
  startAt?: number | null;
  startHasTime?: boolean;
  assigneeIds?: readonly string[];
  completionMode?: CompletionMode;
  parent?: SubtaskParent | null;
};

/**
 * KD-77: only a connected device names the people above a new subtask. Offline it may know older
 * ones; the rules would refuse the subtask, and with it every change queued behind it (assignee,
 * due date, notes). onTaskWrite adds the people when the subtask arrives.
 */
let connected = false;
NetInfo.addEventListener((s) => {
  connected = s.isConnected === true && s.isInternetReachable !== false;
});

/** Creates a task (offline-safe). Returns its id. The short number is added by a Function. */
export function createTask(input: NewTaskFields): string {
  const pid = requirePid();
  const { project, dueAt, startAt, parent, ...rest } = input;
  const taskId = newId(`${paths.project(project.id)}/${COL.tasks}`);
  const data = C.buildNewTask<unknown>(
    {
      ...rest,
      order: appendOrder(`${project.id}/${parent?.id ?? rest.columnId}`, rest.order),
      project,
      creatorId: pid,
      ...dueEdits(dueAt, rest.dueHasTime),
      ...startEdits(startAt, rest.startHasTime),
      parent: parent ?? null,
    },
    now(),
  );
  const { inheritedIds: people, ...withoutPeople } = data;
  // Offline the list may be old by the time it is sent, so the server makes it. Only their own name
  // stays in: without it someone outside the project would not see their new subtask till then, nor
  // may they change it, and it is as good as their right to add it.
  const inheritedIds = connected ? people : people?.filter((id) => id === pid);
  const target = ref(paths.task(project.id, taskId));
  const write = setDoc(
    target,
    (inheritedIds?.length ? { ...withoutPeople, inheritedIds } : withoutPeople) as DocumentData,
  );
  // Somebody may have been unassigned above it this very moment, and the rules then refuse the
  // list. The subtask matters more: save it without, and onTaskWrite adds them (KD-77).
  const saved = inheritedIds?.length
    ? write.catch((e: unknown) => {
        // Android and iOS say `firestore/permission-denied`.
        const code = String((e as { code?: unknown } | null)?.code);
        if (!code.includes('permission-denied')) throw e;
        return setDoc(target, withoutPeople as DocumentData);
      })
    : write;
  commit(saved, {
    label: 'Add task',
    projectId: project.id,
    taskId,
  });
  return taskId;
}

/** Creates a subtask under `parent`, in the first Not started status, appended to `siblings`. */
export function createSubtask(
  project: ProjectForTask,
  parent: SubtaskParent,
  title: string,
  siblings: readonly Pick<TaskDoc, 'order'>[] = [],
): string {
  const column = C.firstColumnOf(project.columns, 'open') ?? project.columns[0];
  return createTask({
    project,
    title,
    columnId: column?.id ?? '',
    order: orderAtEnd(siblings),
    parent,
  });
}

/** Editable task fields. Dates are epoch millis. */
export type TaskPatch = {
  title?: string;
  description?: string;
  priority?: Priority | null;
  tagIds?: readonly string[];
  dueAt?: number | null;
  dueHasTime?: boolean;
  startAt?: number | null;
  startHasTime?: boolean;
  completionMode?: CompletionMode;
  /** M3: the task repeats, so removing its due date also stops the repeat (12A.14). */
  repeating?: boolean;
};

/**
 * Due date fields for a write (E60): a date-only value (UI: any time on the local day) is stored
 * as that day's 12:00 UTC plus its floating 'YYYY-MM-DD'; a timed one as the instant.
 */
function dueEdits(dueAt: number | null | undefined, hasTime: boolean | undefined) {
  if (dueAt === undefined) return {};
  const w = dateWrite(dueAt, hasTime);
  return { dueAt: ts(w.at), dueDate: w.day };
}

function startEdits(startAt: number | null | undefined, hasTime: boolean | undefined) {
  if (startAt === undefined) return {};
  const w = dateWrite(startAt, hasTime);
  return { startAt: ts(w.at), startDate: w.day };
}

/** Field edits (T3, pickers). Only the given fields are written. */
export function updateTask(projectId: string, taskId: string, patch: TaskPatch) {
  const { dueAt, startAt, ...rest } = patch;
  const edits: C.TaskEdits<unknown> = {
    ...rest,
    ...dueEdits(dueAt, patch.dueHasTime),
    ...startEdits(startAt, patch.startHasTime),
  };
  update(paths.task(projectId, taskId), C.editTask(requirePid(), edits, now()), 'Edit task', {
    projectId,
    taskId,
  });
}

/** Make a task a subtask of `parent` (or top level with null). */
export function setTaskParent(
  projectId: string,
  taskId: string,
  parent: Pick<TaskDoc, 'id' | 'ancestorIds'> | null,
) {
  update(
    paths.task(projectId, taskId),
    C.setTaskParent(
      taskId,
      parent ? { id: parent.id, ancestorIds: parent.ancestorIds ?? [] } : null,
      requirePid(),
      now(),
    ),
    'Move task',
    { projectId, taskId },
  );
}

/**
 * Drag-and-drop or "Move to": to `columnId` at `order`. Same column = reorder only (no
 * History). Keeps statusCategory and completion in step. `onlyOwnCompletion` for task-only
 * assignees.
 */
export function moveTask(
  project: ProjectForTask,
  task: TaskForMove,
  columnId: string,
  order: string,
  onlyOwnCompletion = false,
) {
  const pid = requirePid();
  const patch =
    columnId === task.columnId
      ? C.reorderTask(pid, order, now())
      : C.moveTask<unknown>(
          { project, task, columnId, order, actorId: pid, onlyOwnCompletion },
          now(),
        );
  update(paths.task(project.id, task.id), patch, 'Move task', {
    projectId: project.id,
    taskId: task.id,
  });
}

/**
 * Status picker / "Move to": appended to the end of the target status. `targetTasks` = tasks
 * currently in that status (for the order key).
 */
export function setStatus(
  project: ProjectForTask,
  task: TaskForMove,
  columnId: string,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
  onlyOwnCompletion = false,
) {
  if (task.columnId === columnId) return;
  moveTask(project, task, columnId, orderAtEnd(targetTasks), onlyOwnCompletion);
}

/**
 * Completion circle (9.2): not done → completeTask (moves to the first Done status when that
 * completes it); done → reopenTask (first Not started status). `targetTasks` = tasks in the
 * status it lands in.
 */
export function toggleComplete(
  project: ProjectForTask,
  task: TaskForMove,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
  onlyOwnCompletion = false,
) {
  const pid = requirePid();
  const order = orderAtEnd(targetTasks);
  const ids = { projectId: project.id, taskId: task.id };
  if (task.statusCategory === 'done') {
    update(
      paths.task(project.id, task.id),
      C.reopenTask<unknown>({ project, task, actorId: pid, order, onlyOwnCompletion }, now()),
      'Reopen task',
      ids,
    );
  } else {
    update(
      paths.task(project.id, task.id),
      C.completeTask<unknown>({ project, task, actorId: pid, order }, now()),
      'Complete task',
      ids,
    );
  }
}

export function archiveTask(projectId: string, taskId: string) {
  update(paths.task(projectId, taskId), C.setTaskArchived(requirePid(), true, now()), 'Archive', {
    projectId,
    taskId,
  });
}

export function unarchiveTask(projectId: string, taskId: string) {
  update(
    paths.task(projectId, taskId),
    C.setTaskArchived(requirePid(), false, now()),
    'Unarchive',
    { projectId, taskId },
  );
}

/** Archives several tasks in one batch ("Archive all done tasks"). */
export function archiveTasks(projectId: string, taskIds: readonly string[]) {
  const pid = requirePid();
  const batch = writeBatch(db());
  for (const id of taskIds) {
    batch.update(ref(paths.task(projectId, id)), C.setTaskArchived(pid, true, now()));
  }
  commit(batch.commit(), { label: 'Archive tasks', projectId });
}

/** Soft delete of the task only; a Function soft-deletes its subtasks. */
export function softDeleteTask(projectId: string, taskId: string) {
  update(paths.task(projectId, taskId), C.softDeleteTask(requirePid(), now()), 'Delete task', {
    projectId,
    taskId,
  });
}

/** Restore (Owners and Members, J10); subtasks deleted with it come back too. */
export function restoreTask(projectId: string, taskId: string) {
  update(paths.task(projectId, taskId), C.restoreTask(requirePid(), now()), 'Restore task', {
    projectId,
    taskId,
  });
}

// ---------- checklist (T3) ----------

type TaskChecklist = Pick<TaskDoc, 'id' | 'projectId' | 'checklist'>;

function checklistWrite(task: TaskChecklist, patch: DocumentData) {
  update(paths.task(task.projectId, task.id), patch, 'Edit checklist', {
    projectId: task.projectId,
    taskId: task.id,
  });
}

/** Adds an item (at `index`, default end). Returns its id. */
export function addChecklistItem(task: TaskChecklist, text: string, index?: number): string {
  const id = shortId();
  checklistWrite(task, C.addChecklistItem(task, { id, text }, requirePid(), index, now()));
  return id;
}

export function toggleChecklistItem(task: TaskChecklist, itemId: string) {
  const item = (task.checklist ?? []).find((i: ChecklistItem) => i.id === itemId);
  if (!item) return;
  checklistWrite(task, C.setChecklistItemDone(task, itemId, !item.done, requirePid(), now()));
}

export function editChecklistItem(task: TaskChecklist, itemId: string, text: string) {
  checklistWrite(task, C.editChecklistItem(task, itemId, text, requirePid(), now()));
}

export function removeChecklistItem(task: TaskChecklist, itemId: string) {
  checklistWrite(task, C.removeChecklistItem(task, itemId, requirePid(), now()));
}

/** F-4d iv: "Delete checklist" empties the whole list in one write. */
export function clearChecklist(task: TaskChecklist) {
  checklistWrite(task, C.stampPatch(requirePid(), now(), { checklist: [] }));
}

export function moveChecklistItem(task: TaskChecklist, itemId: string, toIndex: number) {
  checklistWrite(task, C.moveChecklistItem(task, itemId, toIndex, requirePid(), now()));
}

// ---------- pins (people/{pid}/pins) ----------

function pin(kind: Pin['kind'], projectId: string, taskId: string | null, existing: Pin[]) {
  const pid = requirePid();
  const id = C.pinId(kind, projectId, taskId);
  const order = orderAtEnd(existing.filter((p) => p.kind === kind));
  commit(setDoc(ref(paths.pin(pid, id)), C.buildPin({ kind, projectId, taskId, order })), {
    label: 'Pin',
    projectId,
    taskId,
  });
}

function unpin(kind: Pin['kind'], projectId: string, taskId: string | null) {
  const pid = requirePid();
  const batch = writeBatch(db());
  batch.delete(ref(paths.pin(pid, C.pinId(kind, projectId, taskId))));
  commit(batch.commit(), { label: 'Unpin', projectId, taskId });
}

/** `existing` = current pins (usePins), for the order key. */
export const pinProject = (projectId: string, existing: Pin[] = []) =>
  pin('project', projectId, null, existing);
export const unpinProject = (projectId: string) => unpin('project', projectId, null);
export const pinTask = (projectId: string, taskId: string, existing: Pin[] = []) =>
  pin('task', projectId, taskId, existing);
export const unpinTask = (projectId: string, taskId: string) => unpin('task', projectId, taskId);

/** Moves a pin in the user's pin order (J1). */
export function reorderPin(pinIdValue: string, order: string) {
  commit(updateDoc(ref(paths.pin(requirePid(), pinIdValue)), { order }), {
    label: 'Reorder pins',
  });
}
