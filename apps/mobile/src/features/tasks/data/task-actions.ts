/**
 * Task edits used by task detail, My Tasks and Search. A thin seam over src/data (owned by
 * mobile-board): each action calls the data-layer mutation (sync, never awaited) and records the
 * change locally so History can show it under "Waiting to sync" until the server's audit entry
 * arrives (ux-spec F8, E6). Recorded shapes mirror the server events (shared history.ts).
 */
import {
  defaultAssigneeFor,
  type CompletionMode,
  type Priority,
  type Recurrence,
} from '@karyavali/shared';

import * as data from '@/data';
import { taskDueMs } from '@/data/dates';
import type { Pin, ProjectDoc, TaskDoc } from '@/data/types';
import {
  taskKey,
  useLocalChanges,
  type LocalChange,
} from '@/features/history/stores/local-changes';
import { useAuthStore } from '@/stores/auth';

import type { CircleIntent } from '../domain/completion-flow';

type Change = Omit<LocalChange, 'id'>;

function record(task: Pick<TaskDoc, 'projectId' | 'id'>, change: Change) {
  useLocalChanges.getState().record(taskKey(task.projectId, task.id), change);
}

const field = (
  name: string,
  oldValue: unknown,
  newValue: unknown,
  meta: LocalChange['meta'] = null,
): Change => ({
  type: 'field_changed',
  field: name,
  old: oldValue,
  new: newValue,
  meta,
});

export function renameTask(task: TaskDoc, title: string) {
  const next = title.trim();
  if (!next || next === task.title) return;
  data.updateTask(task.projectId, task.id, { title: next });
  record(task, field('title', task.title, next));
}

export function setDescription(task: TaskDoc, description: string) {
  if (description === (task.description ?? '')) return;
  data.updateTask(task.projectId, task.id, { description });
  record(task, field('description', task.description ?? '', description));
}

export function setPriority(task: TaskDoc, priority: Priority | null) {
  if (priority === (task.priority ?? null)) return;
  data.updateTask(task.projectId, task.id, { priority });
  record(task, field('priority', task.priority ?? null, priority));
}

export function setDate(
  task: TaskDoc,
  kind: 'due' | 'start',
  valueMs: number | null,
  hasTime: boolean,
  oldMs: number | null,
) {
  const oldHasTime = kind === 'due' ? task.dueHasTime === true : task.startHasTime === true;
  if (valueMs === oldMs && hasTime === oldHasTime) return;
  if (kind === 'due')
    data.updateTask(task.projectId, task.id, { dueAt: valueMs, dueHasTime: hasTime });
  else data.updateTask(task.projectId, task.id, { startAt: valueMs, startHasTime: hasTime });
  record(
    task,
    field(kind === 'due' ? 'dueAt' : 'startAt', oldMs, valueMs, {
      oldHasTime,
      newHasTime: hasTime,
    }),
  );
}

/**
 * T21/T22: set, change or stop (null) the repeat. Setting it takes the due date off in the same write
 * (KD-86); stopping it leaves the due date alone. The server writes History of the repeat.
 */
export function setRepeat(task: TaskDoc, recurrence: Recurrence | null) {
  data.setTaskRepeat(task.projectId, task.id, recurrence);
  const due = taskDueMs(task);
  if (!recurrence || due == null) return;
  const meta = { oldHasTime: task.dueHasTime === true, newHasTime: false };
  record(task, field('dueAt', due, null, meta));
}

export function setTags(task: TaskDoc, project: ProjectDoc | null, tagIds: string[]) {
  const before = task.tagIds ?? [];
  data.updateTask(task.projectId, task.id, { tagIds });
  const name = (id: string) => project?.tags[id]?.name ?? null;
  for (const id of tagIds)
    if (!before.includes(id))
      record(task, {
        type: 'tag_added',
        field: 'tagIds',
        old: null,
        new: id,
        meta: { tagId: id, name: name(id) },
      });
  for (const id of before)
    if (!tagIds.includes(id))
      record(task, {
        type: 'tag_removed',
        field: 'tagIds',
        old: id,
        new: null,
        meta: { tagId: id, name: name(id) },
      });
}

function recordMove(task: TaskDoc, project: ProjectDoc, columnId: string) {
  const oldCol = project.columns.find((c) => c.id === task.columnId);
  const newCol = project.columns.find((c) => c.id === columnId);
  if (!newCol || columnId === task.columnId) return;
  record(task, {
    type: 'status_moved',
    field: 'columnId',
    old: task.columnId,
    new: columnId,
    meta: {
      oldName: oldCol?.name ?? null,
      newName: newCol.name,
      oldCategory: oldCol?.category ?? null,
      newCategory: newCol.category,
    },
  });
}

export function changeStatus(
  project: ProjectDoc,
  task: TaskDoc,
  columnId: string,
  onlyOwnCompletion = false,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
) {
  if (columnId === task.columnId) return;
  recordMove(task, project, columnId);
  data.setStatus(project, task, columnId, targetTasks, onlyOwnCompletion);
}

/** Completion circle: first Done status, or back to the first Not started one (9.2). */
export function toggleTaskComplete(
  project: ProjectDoc,
  task: TaskDoc,
  onlyOwnCompletion = false,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
) {
  const target =
    task.statusCategory === 'done'
      ? project.columns.find((c) => c.category === 'open')
      : project.columns.find((c) => c.category === 'done');
  if (target) recordMove(task, project, target.id);
  data.toggleComplete(project, task, targetTasks, onlyOwnCompletion);
}

/**
 * Writes what a circle tap means (domain/completion-flow `circleIntent`), after any alert:
 * Anyone completes toggles; Everyone completes marks or unmarks my part; a non-assignee
 * completes for everyone (move to the first Done status).
 */
export function applyCircleIntent(
  project: ProjectDoc,
  task: TaskDoc,
  intent: CircleIntent,
  onlyOwnCompletion = false,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
) {
  switch (intent.kind) {
    case 'approver-only':
    case 'photo-waiting':
    case 'photo-theirs':
      return;
    case 'ask':
      data.markPartDone(project, task, targetTasks);
      return;
    case 'reopen':
    case 'approve':
    case 'complete':
      toggleTaskComplete(project, task, onlyOwnCompletion, targetTasks);
      return;
    case 'reopen-part':
    case 'part-undone': {
      if (task.statusCategory === 'done') {
        const othersDone = Object.keys(task.completion.doneBy ?? {}).some(
          (id) => id !== useAuthStore.getState().pid,
        );
        const target =
          (othersDone ? project.columns.find((c) => c.category === 'in_progress') : null) ??
          project.columns.find((c) => c.category === 'open');
        if (target) recordMove(task, project, target.id);
      }
      data.markPartNotDone(project, task, targetTasks, onlyOwnCompletion);
      return;
    }
    case 'part-done': {
      if (intent.completes) {
        const done = project.columns.find((c) => c.category === 'done');
        if (done) recordMove(task, project, done.id);
      }
      data.markPartDone(project, task, targetTasks);
      return;
    }
    case 'complete-for-everyone': {
      const done = project.columns.find((c) => c.category === 'done');
      if (done) changeStatus(project, task, done.id, onlyOwnCompletion, targetTasks);
      return;
    }
  }
}

/** Completion mode menu (12.4.2). */
export function setCompletionMode(project: ProjectDoc, task: TaskDoc, mode: CompletionMode) {
  if (mode === task.completion.mode) return;
  data.setCompletionMode(project, task, mode);
  record(task, field('completion.mode', task.completion.mode, mode));
}

/** KD-94: a personId, `NO_APPROVER`, or null for "Same as the project". */
export function setApprover(task: TaskDoc, approver: string | null) {
  const before = task.approver ?? null;
  if (approver === before) return;
  data.setTaskApprover(task, approver);
  record(task, {
    type: 'approver_changed',
    field: 'approver',
    old: before,
    new: approver,
    meta: null,
  });
}

/** KD-91: finishing takes a photo, or not any more. */
export function setNeedsPhoto(task: TaskDoc, value: boolean) {
  const before = task.needsPhoto === true;
  if (value === before) return;
  data.setNeedsPhoto(task, value);
  record(task, field('needsPhoto', before, value));
}

/** KD-91: finish my part with this photo. It counts once it has arrived on the server. */
export function finishWithPhoto(task: TaskDoc, file: data.PreparedFile) {
  data.addAttachment(task, file, { finishes: true });
}

/** KD-94 "Send back": open again, with what still needs doing. */
export function sendBack(task: TaskDoc, reason: string) {
  data.sendBackTask(task, reason);
  record(task, {
    type: 'sent_back',
    field: 'sentBack',
    old: null,
    new: reason.trim() || null,
    meta: null,
  });
}

/** T10 Done: replace the assignees; History records each change. */
export function setAssignees(
  task: TaskDoc,
  assigneeIds: readonly string[],
  opts: data.AssignOptions = {},
) {
  const before = task.assigneeIds ?? [];
  const same =
    before.length === assigneeIds.length && before.every((id) => assigneeIds.includes(id));
  if (same && !(opts.addToProject ?? []).length) return;
  data.setAssignees(task, assigneeIds, opts);
  for (const id of assigneeIds)
    if (!before.includes(id))
      record(task, {
        type: 'assignee_added',
        field: 'assigneeIds',
        old: null,
        new: id,
        meta: null,
      });
  for (const id of before)
    if (!assigneeIds.includes(id))
      record(task, {
        type: 'assignee_removed',
        field: 'assigneeIds',
        old: id,
        new: null,
        meta: null,
      });
}

/** "Unassign me" (12.4.9). */
export function unassignMe(task: TaskDoc) {
  const pid = useAuthStore.getState().pid;
  if (!pid || !task.assigneeIds.includes(pid)) return;
  data.unassignMe(task);
  record(task, {
    type: 'assignee_removed',
    field: 'assigneeIds',
    old: pid,
    new: null,
    meta: { self: true },
  });
}

/**
 * "Add subtask". KD-41 (owner 2026-12-24): like a new task, the subtask starts with the project's
 * Default assignee, written right after it as its own change (History, notifications); the
 * subtask's Assignees row changes it like any task's.
 */
export function createSubtask(
  project: ProjectDoc,
  parent: TaskDoc,
  title: string,
  siblings: readonly TaskDoc[],
) {
  const next = title.trim();
  if (!next) return null;
  const id = data.createSubtask(project, parent, next, siblings);
  record(parent, {
    type: 'subtask_added',
    field: null,
    old: null,
    new: id,
    meta: { taskId: id, title: next, reason: 'created' },
  });
  const pid = useAuthStore.getState().pid;
  const assignee = pid ? defaultAssigneeFor(project, pid) : null;
  if (pid && assignee) {
    // Written with no assignees, so that is what the assignment is compared with.
    const written = { projectId: project.id, id, creatorId: pid, assigneeIds: [] } as const;
    setAssignees(written as unknown as TaskDoc, [assignee]);
  }
  return id;
}

// ---------- checklist ----------

export function addChecklistItem(task: TaskDoc, text: string) {
  const next = text.trim();
  if (!next) return null;
  const id = data.addChecklistItem(task, next);
  record(task, {
    type: 'checklist_item_added',
    field: 'checklist',
    old: null,
    new: next,
    meta: { itemId: id, text: next },
  });
  return id;
}

export function toggleChecklistItem(task: TaskDoc, itemId: string) {
  const item = task.checklist?.find((i) => i.id === itemId);
  if (!item) return;
  data.toggleChecklistItem(task, itemId);
  record(task, {
    type: item.done ? 'checklist_item_unchecked' : 'checklist_item_checked',
    field: 'checklist',
    old: null,
    new: item.text,
    meta: { itemId, text: item.text },
  });
}

export function editChecklistItem(task: TaskDoc, itemId: string, text: string) {
  const item = task.checklist?.find((i) => i.id === itemId);
  const next = text.trim();
  if (!item || !next || next === item.text) return;
  data.editChecklistItem(task, itemId, next);
  record(task, {
    type: 'checklist_item_edited',
    field: 'checklist',
    old: item.text,
    new: next,
    meta: { itemId, text: next },
  });
}

export function removeChecklistItem(task: TaskDoc, itemId: string) {
  const item = task.checklist?.find((i) => i.id === itemId);
  if (!item) return;
  data.removeChecklistItem(task, itemId);
  record(task, {
    type: 'checklist_item_removed',
    field: 'checklist',
    old: item.text,
    new: null,
    meta: { itemId, text: item.text },
  });
}

/**
 * F-4d iv: deletes the whole checklist. One write; History gets one "removed" entry per item,
 * the same entries the server's audit diff writes for the cleared list.
 */
export function deleteChecklist(task: TaskDoc) {
  const items = task.checklist ?? [];
  if (items.length === 0) return;
  data.clearChecklist(task);
  for (const item of items)
    record(task, {
      type: 'checklist_item_removed',
      field: 'checklist',
      old: item.text,
      new: null,
      meta: { itemId: item.id, text: item.text },
    });
}

// ---------- lifecycle ----------

export function setArchived(task: TaskDoc, archived: boolean) {
  if (archived === task.archived) return;
  if (archived) data.archiveTask(task.projectId, task.id);
  else data.unarchiveTask(task.projectId, task.id);
  record(task, {
    type: archived ? 'task_archived' : 'task_unarchived',
    field: 'archived',
    old: !archived,
    new: archived,
    meta: null,
  });
}

/** Soft delete; the backend cascades to subtasks. */
export function deleteTask(task: TaskDoc) {
  data.softDeleteTask(task.projectId, task.id);
}

export function restoreTask(task: TaskDoc) {
  data.restoreTask(task.projectId, task.id);
  record(task, { type: 'task_restored', field: 'deletedAt', old: null, new: null, meta: null });
}

export function setPinned(task: Pick<TaskDoc, 'projectId' | 'id'>, pinned: boolean, pins: Pin[]) {
  if (pinned) data.pinTask(task.projectId, task.id, pins);
  else data.unpinTask(task.projectId, task.id);
}
