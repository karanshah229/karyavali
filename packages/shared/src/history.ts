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
 * | assignee_added           | assigneeIds  | null / personId               | null                                      |
 * | assignee_removed         | assigneeIds  | personId / null               | self? (Unassign me), reason? ('member_removed') |
 * | added_to_project (M2)    | members      | null / personId               | personId, pending                         |
 * | person_joined (M2)       | null         | null / personId               | personId (actorKind system)               |
 * | completed_by             | completion.doneBy | null / personId          | taskComplete, mode, done, total (M2)      |
 * | completion_undone        | completion.doneBy | personId / null          | taskComplete, mode, done, total (M2)      |
 * | field_changed            | completion.mode | 'any'/'all' old / new      | null                                      |
 * | link_added (M2)          | links        | null / otherTaskId            | HistoryMeta.link_added                    |
 * | link_removed (M2)        | links        | otherTaskId / null            | HistoryMeta.link_removed                  |
 * | comment_added            | body         | null / body                   | commentId, parentCommentId, parentAuthorId, mentionIds |
 * | comment_edited           | body         | old / new body                | commentId, mentionIds, addedMentionIds    |
 * | comment_deleted          | body         | null / null (text: author-only store) | commentId                         |
 * | shared_whatsapp          | null         | null / null                   | channel, personIds (M2b; recordShare)     |
 * | attachment_added (M2b)   | attachments  | null / attachmentId           | attachmentId, name, mime, size, commentId |
 * | attachment_removed (M2b) | attachments  | attachmentId / null           | attachmentId, name, mime, size, commentId |
 * | field_changed            | coverAttachmentId | old / new id or null     | oldName, newName (M2b: file names)        |
 * | person_reassigned (M2b)  | assigneeIds  | old personId / new personId   | fromPersonId, toPersonId                  |
 *
 * Long text values (description, comment bodies) are stored truncated (M2,
 * costs.md): `old`/`new` hold the first AUDIT_TEXT_LIMIT characters and
 * `meta.truncated` lists which (`['old']`, `['new']` or both), with
 * `meta.oldHash` / `meta.newHash` = SHA-256 (hex) of the full text.
 *
 * `status_moved.meta.reason` is `status_deleted` (its Status was deleted) or
 * `completed_by_all` (M2: the Function moved it to Done because its
 * completion became complete, e.g. the last assignee completed in "Everyone
 * completes", or the last not-done assignee was unassigned). Its actor is the
 * person whose write completed it. A move into Done in "Everyone completes"
 * before everyone marked their part ("completed this for everyone") carries
 * `meta.forced: true` and `meta.doneCount` / `meta.total` (ux-spec E22).
 *
 * Project History (projects/{p}/audit, M2) uses the same envelope with
 * `ProjectAuditEventType` and `ProjectHistoryMeta`:
 *
 * | type                  | field   | old / new                     | actor                         |
 * |-----------------------|---------|-------------------------------|-------------------------------|
 * | member_added          | members | null / personId               | who added them                |
 * | member_role_changed   | role    | old role / new role           | the owner                     |
 * | member_joined         | state   | 'pending' / 'active'          | the person (actorKind system) |
 * | member_removed        | members | personId / null               | the owner (meta.unassignedCount) |
 * | member_left           | members | personId / null               | the person                    |
 * | owner_transferred     | ownerId | old owner id / new owner id   | the old owner                 |
 * | default_completion_changed | defaultCompletionMode | old / new mode | the owner                |
 *
 * Column and tag names are resolved at write time from the project (including
 * deleted Statuses and tags), so a later rename does not rewrite History.
 * `actorKind` is `user` for client writes (actor = lastModifiedBy) and for
 * Function writes made on a user's behalf (cascade delete/restore, moves after
 * a Status is deleted, tag removal after a tag is deleted).
 */
import type {
  CompletionMode,
  MemberState,
  MemberVia,
  PersonId,
  ProjectId,
  RelationType,
  Role,
  StatusCategory,
  TaskId,
} from './types';

/** Max characters of a text value stored in a History entry (longer ones are truncated + hashed). */
export const AUDIT_TEXT_LIMIT = 500;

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
    reason?: 'status_deleted' | 'completed_by_all';
    openBlockerIds?: TaskId[];
    forced?: true;
    doneCount?: number;
    total?: number;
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
  completed_by: { taskComplete: boolean; mode: CompletionMode; done: number; total: number };
  completion_undone: { taskComplete: boolean; mode: CompletionMode; done: number; total: number };
  link_added: RelationHistoryMeta;
  link_removed: RelationHistoryMeta;
  comment_added: {
    commentId: string;
    parentCommentId: string | null;
    /** Author of the comment replied to ("replied to {name}"). */
    parentAuthorId: PersonId | null;
    mentionIds: PersonId[];
  };
  assignee_removed: { self?: true; reason?: 'member_removed' } | null;
  added_to_project: { personId: PersonId; pending: boolean };
  person_joined: { personId: PersonId };
  comment_edited: { commentId: string; mentionIds: PersonId[]; addedMentionIds: PersonId[] };
  comment_deleted: { commentId: string };
  attachment_added: AttachmentHistoryMeta;
  attachment_removed: AttachmentHistoryMeta;
  /** field_changed on coverAttachmentId (M2b): file names for "set {file} as the cover". */
  cover_changed: { oldName: string | null; newName: string | null };
  person_reassigned: { fromPersonId: PersonId; toPersonId: PersonId };
  /** recordShare (M2b): the people WhatsApp was opened for; [] from older apps. */
  shared_whatsapp: { channel: 'whatsapp'; personIds: PersonId[] };
}

/** Max people in one recordShare call (T11 sends to the task's assignees). */
export const SHARE_MAX_PEOPLE = 50;

/**
 * Request of the `recordShare` callable (ux-spec 12.6): History "shared this
 * on WhatsApp with {names}". `personIds` are the people WhatsApp was opened
 * for, in order; the app resolves their names (L2) when it shows History.
 */
export interface RecordShareRequest {
  projectId: ProjectId;
  taskId: TaskId;
  personIds: PersonId[];
}

const PERSON_ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * `RecordShareRequest.personIds` as stored: unique, in order. Missing (older
 * apps) gives []; a non-list, a bad id or more than SHARE_MAX_PEOPLE gives null.
 */
export function cleanSharePersonIds(v: unknown): PersonId[] | null {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > SHARE_MAX_PEOPLE) return null;
  if (!v.every((id): id is string => typeof id === 'string' && PERSON_ID.test(id))) return null;
  return [...new Set(v)];
}

export interface AttachmentHistoryMeta {
  attachmentId: string;
  name: string | null;
  mime: string | null;
  size: number | null;
  commentId: string | null;
}

/** Present in meta when old/new text was cut to AUDIT_TEXT_LIMIT. */
export interface TruncationMeta {
  truncated?: ('old' | 'new')[];
  oldHash?: string;
  newHash?: string;
}

/** Relation events name the other task as it was when the event was written. */
export interface RelationHistoryMeta {
  /** The type as seen from THIS task (blocked_by: "this is blocked by {other}"). */
  relationType: RelationType;
  otherProjectId: ProjectId;
  otherTaskId: TaskId;
  otherTitle: string | null;
  /** e.g. "HOME-12"; null while the number is pending or unknown. */
  otherShortId: string | null;
}

export interface ProjectHistoryMeta {
  member_added: { personId: PersonId; role: Role; via: MemberVia; state: MemberState };
  member_role_changed: { personId: PersonId };
  member_joined: { personId: PersonId };
  member_removed: { personId: PersonId; role: Role | null; unassignedCount: number };
  member_left: { personId: PersonId; role: Role | null };
  owner_transferred: { fromPersonId: PersonId; toPersonId: PersonId };
  default_completion_changed: null;
}

/**
 * English sentences for the M2 History events, from ux-spec §16.3 (the app
 * owns the final strings; these keys map events to them). `{actor}` is "You"
 * or the L2 name (bold), `{name}` a person's L2 name, `{task}` the other
 * task's short ID and title. Keys are event types, with a suffix for variants.
 */
export const M2_HISTORY_SENTENCES = {
  comment_added: '{actor} commented',
  comment_added_reply: '{actor} replied to {name}',
  comment_edited: '{actor} edited a comment',
  comment_deleted: '{actor} deleted a comment',
  assignee_added: '{actor} assigned {name}',
  assignee_added_you: '{actor} assigned you',
  assignee_added_self: 'You assigned yourself',
  assignee_removed: '{actor} unassigned {name}',
  assignee_removed_self: '{name} unassigned themselves',
  assignee_removed_member_removed: '{actor} unassigned {name} (removed from the project)',
  added_to_project: '{actor} added {name} to the project',
  added_to_project_pending: '{actor} added {name} to the project (joins when they sign up)',
  person_joined: '{name} joined Karyavali',
  completion_mode_all: '{actor} changed completion to Everyone completes',
  completion_mode_any: '{actor} changed completion to Anyone completes',
  part_done: '{actor} marked their part done ({n} of {m})',
  part_undone: '{actor} marked their part not done ({n} of {m})',
  completed: '{actor} completed this',
  completed_forced: '{actor} completed this for everyone ({n} of {m} had marked their part)',
  link_added_blocked_by: '{actor} marked this as blocked by {task}',
  link_added_blocks: '{actor} marked this as blocking {task}',
  link_added_relates_to: '{actor} marked this as related to {task}',
  link_removed_blocked_by: '{actor} removed blocked by {task}',
  link_removed_blocks: '{actor} removed blocking {task}',
  link_removed_relates_to: '{actor} removed related to {task}',
  link_hidden_blocked_by: "{actor} marked this as blocked by a task you can't see",
  member_added: '{actor} added {name} as a {role}',
  member_added_pending: '{actor} added {name} as a {role} (joins when they sign up)',
  member_joined: '{name} joined Karyavali and the project',
  member_role_changed: '{actor} made {name} a {role}',
  member_removed: '{actor} removed {name}',
  member_removed_unassigned: '{actor} removed {name} and unassigned them from {n} tasks',
  member_left: '{name} left the project',
  owner_transferred: '{actor} made {name} the owner',
  default_completion_changed_all: '{actor} set the default to Everyone completes',
  default_completion_changed_any: '{actor} set the default to Anyone completes',
  // M2b
  attachment_added: '{actor} attached {file}',
  attachment_removed: '{actor} removed the attachment {file}',
  cover_set: '{actor} set {file} as the cover',
  cover_removed: '{actor} removed the cover',
  person_reassigned: "{actor} moved this from {name}'s old number to the new one",
  shared_whatsapp: '{actor} shared this on WhatsApp with {names}',
  shared_whatsapp_no_names: '{actor} shared this on WhatsApp',
} as const;
export type M2HistorySentenceKey = keyof typeof M2_HISTORY_SENTENCES;
