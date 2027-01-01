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
 * | field_changed (M4)       | custom:{fieldId} | old / new stored value    | fieldName, fieldType, oldLabel, newLabel  |
 * | field_deleted (M4)       | custom:{fieldId} | old value / null          | fieldName, fieldType, oldLabel            |
 * | field_option_deleted (M4)| custom:{fieldId} | option id / null          | fieldName, fieldType, oldLabel (option)   |
 * | task_imported (M4)       | null         | null / null                   | fileName, importRef, importId             |
 * | approver_changed (KD-94) | approver     | old / new personId, 'none' or null | null                                 |
 * | field_changed (KD-91)    | needsPhoto   | true / false                  | null                                      |
 * | sent_back (KD-94)        | sentBack     | null / reason or null         | null                                      |
 * | created_from_template (M4)| null        | null / null                   | templateName                              |
 *
 * M4 automation: entries written by a rule have `actorKind: 'automation'`,
 * `actorId` = the rule id, and every entry's meta also carries
 * `AutomationHistoryMeta` (`ruleName`, `causeActorId`, `causeEventId`,
 * `causeType`) for "Automation "{rule}"" and the muted cause line.
 *
 * Long text values (description, comment bodies) are stored truncated (M2,
 * costs.md): `old`/`new` hold the first AUDIT_TEXT_LIMIT characters and
 * `meta.truncated` lists which (`['old']`, `['new']` or both), with
 * `meta.oldHash` / `meta.newHash` = SHA-256 (hex) of the full text.
 *
 * KD-94: `completed_by.meta.waitingFor` is the approver when that part made the task wait for them,
 * and `status_moved.meta.approved` is true when the move into Done approved a waiting task. Older
 * apps ignore both and show the sentence without them.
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
 * | task_person_added     | members | null / personId               | who assigned them (KD-103)    |
 * | owner_transferred     | ownerId | old owner id / new owner id   | the old owner                 |
 * | default_completion_changed | defaultCompletionMode | old / new mode | the owner                |
 * | default_assignee_changed | defaultAssignee | old / new ('creator', personId or null) | the owner (KD-41) |
 * | approver_changed | approver | old / new (personId, 'none' or null) | the owner (KD-94); `meta.account`: on their account |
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

/** Extra meta on every History entry written by a rule (12B.10, E74). */
export interface AutomationHistoryMeta {
  ruleName: string;
  /** The person whose change started the rule ("After {name} …"). */
  causeActorId: PersonId | null;
  causeEventId: string | null;
  /** created | moved_to | completed | subtasks_done | field_changed:{field}. */
  causeType: string | null;
  /** moved_to: the status name ("After {name} moved this to {status}"); null on older entries. */
  causeStatusName?: string | null;
}

/** Meta of M4 field and provenance entries. */
export interface M4HistoryMeta {
  field_changed_custom: {
    fieldName: string;
    fieldType: string;
    oldLabel: string | null;
    newLabel: string | null;
  };
  field_deleted: { fieldName: string; fieldType: string; oldLabel: string | null };
  field_option_deleted: { fieldName: string; fieldType: string; oldLabel: string | null };
  task_imported: { fileName: string; importRef: string | null; importId: string };
  created_from_template: { templateName: string };
}

/**
 * M4 History sentences (ux-spec 16.3 "M4 History sentences" and "Project
 * history"). `{field}` = meta.fieldName, values per 12B.5 display rules;
 * automation entries prefix "Automation "{rule}"" to the M1–M3 verb.
 */
export const M4_HISTORY_SENTENCES = {
  field_set: '{actor} set {field} to {value}',
  field_changed: '{actor} changed {field} from {old} to {new}',
  field_changed_text: '{actor} changed {field}',
  field_cleared: '{actor} cleared {field} (it was {old})',
  field_turned_on: '{actor} turned on {field}',
  field_turned_off: '{actor} turned off {field}',
  field_deleted: '{actor} deleted the field {field} (it was {value})',
  field_option_deleted: '{actor} deleted the option {option}, so {field} was cleared',
  automation_actor: 'Automation "{rule}"',
  cause_moved: 'After {name} moved this to {status}',
  cause_changed: 'After {name} changed {field}',
  cause_created: 'After {name} created this',
  cause_completed: 'After {name} completed this',
  cause_subtasks_done: 'After {name} completed its last subtask',
  task_imported: '{actor} imported this from {file} ({id})',
  task_imported_no_id: '{actor} imported this from {file}',
  created_from_template: '{actor} created this from the template {template}',
  // Project history (J13 "Fields and rules").
  field_added: '{actor} added the field {field} ({type})',
  field_renamed: '{actor} renamed the field {old} to {new}',
  field_deleted_project: '{actor} deleted the field {field}',
  field_option_added: '{actor} added the option {option} to {field}',
  field_option_renamed: '{actor} renamed the option {old} to {new} in {field}',
  field_option_deleted_project: '{actor} deleted the option {option} from {field}',
  rule_added: '{actor} added the rule "{rule}"',
  rule_changed: '{actor} changed the rule "{rule}"',
  rule_enabled: '{actor} turned on the rule "{rule}"',
  rule_disabled: '{actor} turned off the rule "{rule}"',
  rule_deleted: '{actor} deleted the rule "{rule}"',
  rule_paused: 'The rule "{rule}" paused: {reason}',
  tasks_imported: '{actor} imported {n} tasks from {file}',
  project_from_template: '{actor} created this project from the template {template}',
} as const;
export type M4HistorySentenceKey = keyof typeof M4_HISTORY_SENTENCES;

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
    /** KD-94: the approver took a waiting task into Done. */
    approved?: true;
    /** KD-91: it needed a photo, and was finished without one. */
    noPhoto?: true;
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
  completed_by: {
    taskComplete: boolean;
    mode: CompletionMode;
    done: number;
    total: number;
    /** KD-94: who it now waits for. */
    waitingFor?: PersonId;
  };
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
  // ---------------------------------------------------------------- M3
  /**
   * On the original: `{ side: 'original' }` only; the other project is never
   * named (A48; members of the original's project can read it). On the
   * Linked task: where it comes from.
   */
  mirror_added:
    | { side: 'original'; restored?: true }
    | {
        side: 'linked';
        sourceProjectId: ProjectId;
        sourceTaskId: TaskId;
        sourceProjectName: string | null;
        sourceShortId: string | null;
        restored?: true;
      };
  /** On the original. `actorId` is null (actorKind system) when the remover can't see the original. */
  mirror_removed: { side: 'original' };
  /** On the Linked task: "The original moved to {statusLabel}, so this moved to {toName}". */
  mirror_synced: {
    statusLabel: string;
    category: StatusCategory;
    fromColumnId: string | null;
    toColumnId: string;
    fromName: string | null;
    toName: string | null;
  };
  /** On the Linked task: "This stopped updating: …" (`personId` = the adder for no_access). */
  mirror_frozen: { reason: 'deleted' | 'no_access'; personId: PersonId | null };
  mirror_resumed: null;
  /** On the Linked task: "The original repeated. This now shows {shortId}". */
  mirror_followed_repeat: { fromTaskId: TaskId; toTaskId: TaskId; shortId: string | null };
  /** On the copy: "created this as a copy of {ID} {title}". */
  copied_from: CopyHistoryMeta;
  /** On the original: "made a copy: {ID} {title}". */
  copy_made: CopyHistoryMeta;
  /** old/new = minutes. */
  time_logged: { logId: string; personId: PersonId; minutes: number; workDate: string };
  time_edited: {
    logId: string;
    oldMinutes: number;
    newMinutes: number;
    oldWorkDate: string;
    newWorkDate: string;
  };
  time_deleted: { logId: string; minutes: number; workDate: string };
  /** old / new = the schedule (`recurrenceRuleOf`); summary = recurrenceSummary(new). */
  recurrence_set: { summary: string };
  recurrence_changed: { summary: string };
  /** reason `due_cleared`: the due date was removed (12A.14). */
  recurrence_stopped: { reason?: 'due_cleared' } | null;
  /**
   * On the completed task: "Next one created: {ID}", with ", due {date}" if it has one (KD-86), or
   * "This was the last one" (last).
   */
  recurrence_spawned:
    | {
        last?: false;
        nextTaskId: TaskId;
        /** The next task's short ID ("HOME-13"; its number is reserved when it's made). */
        nextShortId: string | null;
        /** Null (and dueDate too) when the next one has no due date (KD-86). */
        dueAtMs: number | null;
        dueHasTime: boolean;
        dueDate: string | null;
      }
    | { last: true };
  /** On the new task: "Created as the next one after {ID}". */
  created_from_recurrence: { previousTaskId: TaskId; previousShortId: string | null };
  /** Move to project (12A.7). */
  moved_project: {
    fromProjectId: ProjectId;
    toProjectId: ProjectId;
    fromProjectName: string | null;
    toProjectName: string | null;
    fromShortId: string | null;
    toShortId: string | null;
    droppedTagNames: string[];
  };
}

/** The other task of a copy, named as it was when the copy was made. */
export interface CopyHistoryMeta {
  otherProjectId: ProjectId;
  otherTaskId: TaskId;
  otherTitle: string | null;
  otherShortId: string | null;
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
  /** `role` null: they had own tasks only (KD-103). */
  member_left: { personId: PersonId; role: Role | null };
  task_person_added: { personId: PersonId; taskId: TaskId | null };
  owner_transferred: { fromPersonId: PersonId; toPersonId: PersonId };
  default_completion_changed: null;
  default_assignee_changed: null;
  /** `account`: it follows from the Owner's account; missing: chosen in the project. */
  approver_changed: { account: true } | null;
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
  default_assignee_changed_person: '{actor} set the default assignee to {name}',
  default_assignee_changed_creator: '{actor} set the default assignee to whoever creates the task',
  default_assignee_changed_none: '{actor} removed the default assignee',
  // KD-94 (task and project History; `finished_waiting` is completed_by with waitingFor)
  finished_waiting: '{actor} finished this. Waiting for {name} to approve',
  approved: '{actor} approved this',
  sent_back: '{actor} sent this back',
  sent_back_reason: '{actor} sent this back: {reason}',
  approver_changed_person: '{actor} set the approver to {name}',
  approver_changed_none: '{actor} set No approver',
  approver_changed_inherit: '{actor} removed the approver set here',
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

/**
 * M3 History sentences (ux-spec §16.3 "M3 History sentences"). `{project}` is
 * the original's project (on a Linked task), `{status}` the original's status,
 * `{new}` / `{old}` this project's statuses, `{rule}` recurrenceSummary(),
 * `{duration}` formatDuration(), `{task}` a short ID and title.
 *
 * | type                    | on              | key                                   |
 * |-------------------------|-----------------|---------------------------------------|
 * | mirror_added            | original        | mirror_added_original                 |
 * | mirror_removed          | original        | mirror_removed_original / _hidden (actorId null) |
 * | mirror_added            | Linked task     | mirror_added_linked                   |
 * | status_moved            | Linked task     | M1 status sentence (placement)        |
 * | mirror_synced           | Linked task     | mirror_synced                         |
 * | mirror_frozen           | Linked task     | mirror_frozen_deleted / _no_access    |
 * | mirror_resumed          | Linked task     | mirror_resumed                        |
 * | mirror_followed_repeat  | Linked task     | mirror_followed_repeat                |
 * | moved_project           | moved task      | moved_project / _tags                 |
 * | copied_from / copy_made | copy / original | copied_from(_hidden) / copy_made(_hidden) |
 * | link_removed clones     | both            | link_removed_clones / _cloned_by      |
 * | time_*                  | task            | time_logged(_date) / time_edited / time_deleted |
 * | recurrence_*            | task            | recurrence_set / _changed / _stopped  |
 * | recurrence_spawned      | completed task  | recurrence_spawned / _no_due / _last  |
 * | created_from_recurrence | new task        | created_from_recurrence               |
 */
export const M3_HISTORY_SENTENCES = {
  mirror_added_original: '{actor} added this to another project',
  mirror_removed_original: '{actor} removed this from another project',
  mirror_removed_hidden: 'This was removed from another project',
  mirror_added_linked: '{actor} added this from {project}',
  mirror_synced: 'The original moved to {status}, so this moved to {new}',
  mirror_frozen_deleted: 'This stopped updating: the original was deleted',
  mirror_frozen_no_access: 'This stopped updating: {name} can no longer see the original',
  mirror_resumed: 'This is updating again',
  mirror_followed_repeat: 'The original repeated. This now shows {id}',
  moved_project: '{actor} moved this from {old project} ({old id}) to {new project}',
  moved_project_tags:
    '{actor} moved this from {old project} ({old id}) to {new project} and removed the tags {tags}',
  copied_from: '{actor} created this as a copy of {task}',
  copied_from_hidden: "{actor} created this as a copy of a task you can't see",
  copy_made: '{actor} made a copy: {task}',
  copy_made_hidden: "{actor} made a copy in a project you can't see",
  link_removed_clones: '{actor} removed clones {id}',
  link_removed_cloned_by: '{actor} removed cloned by {id}',
  time_logged: '{actor} logged {duration}',
  time_logged_date: '{actor} logged {duration} for {date}',
  time_edited: '{actor} changed a time entry from {old} to {new}',
  time_deleted: '{actor} deleted a time entry ({duration})',
  recurrence_set: '{actor} set this to repeat {rule}',
  recurrence_changed: '{actor} changed the repeat to {rule}',
  recurrence_stopped: '{actor} stopped the repeat',
  recurrence_spawned: 'Next one created: {id}, due {date}',
  recurrence_spawned_no_due: 'Next one created: {id}',
  recurrence_spawned_last: 'This was the last one',
  created_from_recurrence: 'Created as the next one after {id}',
} as const;
export type M3HistorySentenceKey = keyof typeof M3_HISTORY_SENTENCES;
