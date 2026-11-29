/**
 * History (audit) event shapes written by onTaskWrite, for the client sentence
 * formatter (ux-spec §16.3). Every event is an `AuditEvent`:
 * `{ at, actorId, actorKind, type, field, old, new, meta }`.
 *
 * | type                     | field        | old / new                     | meta (HistoryMeta[type])                  |
 * |--------------------------|--------------|-------------------------------|-------------------------------------------|
 * | task_created             | null         | null / null                   | title, columnId, columnName, statusCategory, assigneeIds, kind, parentId |
 * | field_changed            | title        | old title / new title         | null                                      |
 * | field_changed            | description  | old / new text                | null                                      |
 * | field_changed            | priority     | old / new (null = None)       | null                                      |
 * | field_changed            | dueAt        | old / new Timestamp or null   | oldHasTime, newHasTime                    |
 * | field_changed            | startAt      | old / new Timestamp or null   | oldHasTime, newHasTime                    |
 * | field_changed            | parentId     | old / new parent id or null   | null                                      |
 * | field_changed            | completion.mode, fields, coverAttachmentId, recurrence | old / new | null |
 * | status_moved             | columnId     | old / new column id           | oldName, newName, oldCategory, newCategory, reason?, openBlockerIds? |
 * | tag_added / tag_removed  | tagIds       | null / tagId · tagId / null   | tagId, name (null if unknown)             |
 * | checklist_item_added     | checklist    | null / text                   | itemId, text                              |
 * | checklist_item_checked   | checklist    | null / text                   | itemId, text                              |
 * | checklist_item_unchecked | checklist    | null / text                   | itemId, text                              |
 * | checklist_item_edited    | checklist    | old text / new text           | itemId, text                              |
 * | checklist_item_removed   | checklist    | text / null                   | itemId, text                              |
 * | subtask_added            | null         | null / subtask id             | taskId, title, reason                     |
 * | subtask_removed          | null         | subtask id / null             | taskId, title, reason                     |
 * | task_archived / task_unarchived | archived | false/true · true/false   | null                                      |
 * | task_deleted             | deletedAt    | null / Timestamp              | cascadeFrom? (ancestor id)                |
 * | task_restored            | deletedAt    | Timestamp / null              | cascadeFrom? (ancestor id)                |
 * | assignee_added/removed, completed_by, completion_undone, comment_*, shared_whatsapp | unchanged from M0 |
 *
 * Column and tag names are resolved at write time from the project (including
 * deleted Statuses and tags), so a later rename does not rewrite History.
 * `actorKind` is `user` for client writes (actor = lastModifiedBy) and for
 * Function writes made on a user's behalf (cascade delete/restore, moves after
 * a Status is deleted, tag removal after a tag is deleted).
 */
import type { StatusCategory, TaskId } from './types';

export type SubtaskReason = 'created' | 'reparented' | 'deleted' | 'restored';

export interface HistoryMeta {
  task_created: {
    title: string | null;
    columnId: string | null;
    columnName: string | null;
    statusCategory: StatusCategory | null;
    assigneeIds: string[];
    kind: string;
    parentId: TaskId | null;
  };
  status_moved: {
    oldName: string | null;
    newName: string | null;
    oldCategory: StatusCategory | null;
    newCategory: StatusCategory | null;
    /** Set when the Function moved the task: its Status was deleted. */
    reason?: 'status_deleted';
    openBlockerIds?: TaskId[];
  };
  tag_added: { tagId: string; name: string | null };
  tag_removed: { tagId: string; name: string | null };
  checklist_item_added: { itemId: string; text: string };
  checklist_item_checked: { itemId: string; text: string };
  checklist_item_unchecked: { itemId: string; text: string };
  checklist_item_edited: { itemId: string; text: string };
  checklist_item_removed: { itemId: string; text: string };
  subtask_added: { taskId: TaskId; title: string | null; reason: SubtaskReason };
  subtask_removed: { taskId: TaskId; title: string | null; reason: SubtaskReason };
  task_deleted: { cascadeFrom?: TaskId } | null;
  task_restored: { cascadeFrom?: TaskId } | null;
  date_changed: { oldHasTime: boolean; newHasTime: boolean };
}
