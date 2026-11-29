/**
 * Domain types mirroring `.ai/architecture/data-model.md`.
 *
 * Timestamps are generic (`TS`) so the same shapes work with the client SDK,
 * the Admin SDK and plain tests without this package depending on Firebase.
 */

/** Anything that behaves like a Firestore Timestamp. */
export interface TimestampLike {
  toMillis(): number;
}

/** Stable internal id of a person (people/{personId}). Never a phone number. */
export type PersonId = string;
export type ProjectId = string;
export type TaskId = string;

export const PERSON_STATES = ['active', 'dormant'] as const;
export type PersonState = (typeof PERSON_STATES)[number];

/** Private person record. Written by Cloud Functions only. */
export interface Person<TS = TimestampLike> {
  state: PersonState;
  displayName?: string | null;
  avatarUrl?: string | null;
  phoneE164: string;
  /** HMAC-SHA256 of phoneE164 with a server secret (hex). */
  phoneKey: string;
  authUid?: string | null;
  createdAt: TS;
  claimedAt?: TS | null;
  /** personId of whoever created a dormant record (ensureDormantPerson). */
  createdBy?: PersonId | null;
  theme?: string | null;
  locale?: string | null;
}

/** Public projection of a person, readable by any signed-in user. */
export interface PeoplePublic<TS = TimestampLike> {
  state: PersonState;
  displayName: string | null;
  avatarUrl: string | null;
  /** e.g. "+91 98765-XXXXX"; shown when no contact name or profile name exists. */
  phoneMasked: string;
  updatedAt: TS;
}

/** Server-only uniqueness index: phoneKeys/{phoneKey}. */
export interface PhoneKeyIndex {
  personId: PersonId;
}

export const STATUS_CATEGORIES = ['open', 'in_progress', 'done'] as const;
/** Status type: Not started / In progress / Done (glossary). */
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const COMPLETION_MODES = ['any', 'all'] as const;
export type CompletionMode = (typeof COMPLETION_MODES)[number];

export const ROLES = ['owner', 'member', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** A Status (Kanban column) of a project. */
export interface Column {
  id: string;
  name: string;
  category: StatusCategory;
  order: string;
}

export interface Tag {
  name: string;
  color: string;
}

/**
 * A Status that was deleted, kept on the project (server-written) so History
 * can still name it and late writes into it can be redirected.
 */
export interface DeletedColumn {
  name: string;
  category: StatusCategory;
  /** Where its tasks were moved. */
  movedTo: string;
}

/** A tag that was deleted, kept (server-written) so History can still name it. */
export type DeletedTag = Tag;

export interface Project<TS = TimestampLike> {
  name: string;
  description?: string | null;
  color?: string | null;
  avatar?: string | null;
  /** Short key such as "HOME", used for short task ids (HOME-12). */
  key: string;
  /** Next short task number; incremented by a Function only. */
  nextNumber: number;
  ownerId: PersonId;
  /** Active and pending members; kept in sync with members/ by a Function. */
  memberIds: PersonId[];
  columns: Column[];
  tags: Record<string, Tag>;
  defaultCompletionMode: CompletionMode;
  fieldDefs?: Record<string, unknown>;
  archived: boolean;
  /** True for the Personal project created at sign-up (id personal_<pid>, key ME). */
  personal?: boolean;
  /**
   * Status deletion instructions written by the owner together with the new
   * `columns`: removed column id -> column id its tasks move to. Applied and
   * cleared by the onProjectWrite Function (see contracts.ts `deleteColumn`).
   */
  columnMoves?: Record<string, string> | null;
  /** Server-written: deleted Statuses (for History names and late writes). */
  deletedColumns?: Record<string, DeletedColumn>;
  /** Server-written: deleted tags (for History names). */
  deletedTags?: Record<string, DeletedTag>;
  createdAt: TS;
  updatedAt: TS;
  lastModifiedBy: PersonId;
}

export const MEMBER_STATES = ['active', 'pending'] as const;
export type MemberState = (typeof MEMBER_STATES)[number];
export const MEMBER_VIA = ['invite', 'assignment', 'creator'] as const;
export type MemberVia = (typeof MEMBER_VIA)[number];

/** projects/{projectId}/members/{personId} */
export interface Member<TS = TimestampLike> {
  role: Role;
  state: MemberState;
  addedBy: PersonId;
  addedAt: TS;
  via: MemberVia;
}

export interface Completion<TS = TimestampLike> {
  mode: CompletionMode;
  /** personId -> when they marked it done. */
  doneBy: Record<PersonId, TS>;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export const TASK_KINDS = ['task', 'mirror'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const LINK_STATES = ['live', 'frozen'] as const;
export type LinkState = (typeof LINK_STATES)[number];

export interface TaskSource {
  projectId: ProjectId;
  taskId: TaskId;
}

/** Copy of the source task kept on a Linked task (mirror), written by a Function. */
export interface MirrorSnapshot<TS = TimestampLike> {
  title: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  assigneeIds: PersonId[];
  dueAt: TS | null;
  updatedAt: TS;
}

export interface Recurrence<TS = TimestampLike> {
  rule: string;
  nextAt: TS | null;
}

/** projects/{projectId}/tasks/{taskId} */
export interface Task<TS = TimestampLike> {
  kind: TaskKind;
  /** Short number, assigned by a Function after sync. Absent = "pending". */
  number?: number | null;
  title: string;
  description?: string;
  columnId: string;
  statusCategory: StatusCategory;
  /** Fractional index within the column (see ordering.ts). */
  order: string;
  /** null = no priority (None). */
  priority?: Priority | null;
  tagIds: string[];
  assigneeIds: PersonId[];
  /**
   * assigneeIds if not empty, else [creatorId]. Maintained by onTaskWrite;
   * powers My Tasks (`responsibleIds array-contains pid`).
   */
  responsibleIds?: PersonId[];
  completion: Completion<TS>;
  creatorId: PersonId;
  startAt?: TS | null;
  /** false = date-only start (time part ignored). */
  startHasTime?: boolean;
  dueAt?: TS | null;
  /** false = date-only due date; reminders fire at a default local time. */
  dueHasTime?: boolean;
  parentId?: TaskId | null;
  ancestorIds?: TaskId[];
  checklist?: ChecklistItem[];
  fields?: Record<string, unknown>;
  blockedByIds?: TaskId[];
  /** Blockers not done yet (subset of blockedByIds), maintained by a Function (M2). */
  openBlockerIds?: TaskId[];
  openBlockerCount?: number;
  timeLoggedMinutes?: number;
  coverAttachmentId?: string | null;
  recurrence?: Recurrence<TS> | null;
  archived: boolean;
  /** Soft delete. Always present (null when live) so `deletedAt == null` queries match. */
  deletedAt?: TS | null;
  /**
   * Server-written: id of the ancestor whose deletion also deleted this task,
   * so restoring that ancestor restores exactly these descendants.
   */
  deletedWith?: TaskId | null;
  /** Server-written integrity note, e.g. a rejected parent change that would form a cycle. */
  serverNote?: { code: 'parent_cycle'; at: TS } | null;
  createdAt: TS;
  updatedAt: TS;
  lastModifiedBy: PersonId;
  // Linked task (mirror) fields, M3.
  source?: TaskSource;
  linkState?: LinkState;
  snapshot?: MirrorSnapshot<TS>;
}

/** projects/{p}/tasks/{t}/comments/{commentId} */
export interface Comment<TS = TimestampLike> {
  authorId: PersonId;
  body: string;
  parentCommentId?: string | null;
  mentionIds?: PersonId[];
  reactions?: Record<string, PersonId[]>;
  createdAt: TS;
  editedAt?: TS | null;
  deletedAt?: TS | null;
  lastModifiedBy: PersonId;
}

export const AUDIT_ACTOR_KINDS = ['user', 'automation', 'system'] as const;
export type AuditActorKind = (typeof AUDIT_ACTOR_KINDS)[number];

export const AUDIT_EVENT_TYPES = [
  'task_created',
  'task_deleted',
  'task_restored',
  'task_archived',
  'task_unarchived',
  'field_changed',
  'status_moved',
  'tag_added',
  'tag_removed',
  'checklist_item_added',
  'checklist_item_checked',
  'checklist_item_unchecked',
  'checklist_item_edited',
  'checklist_item_removed',
  'subtask_added',
  'subtask_removed',
  'assignee_added',
  'assignee_removed',
  'completed_by',
  'completion_undone',
  'link_added',
  'link_removed',
  'comment_added',
  'comment_edited',
  'comment_deleted',
  'attachment_added',
  'attachment_removed',
  'moved_project',
  'shared_whatsapp',
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/**
 * Task fields recorded as `field_changed`. Other fields have their own event
 * (tags, checklist, archive, status, assignees, completion) or are not audited.
 * `dueAt`/`startAt` events also cover `dueHasTime`/`startHasTime`
 * (meta `{ oldHasTime, newHasTime }`).
 */
export const AUDITED_TASK_FIELDS = [
  'title',
  'description',
  'priority',
  'startAt',
  'dueAt',
  'parentId',
  'fields',
  'coverAttachmentId',
  'recurrence',
  'completion.mode',
] as const;
export type AuditedTaskField = (typeof AUDITED_TASK_FIELDS)[number];

/** projects/{p}/tasks/{t}/audit/{eventId}. Append-only, written by Functions. */
export interface AuditEvent<TS = TimestampLike> {
  at: TS;
  actorId: PersonId | null;
  actorKind: AuditActorKind;
  type: AuditEventType;
  field: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
}

export const PIN_KINDS = ['project', 'task'] as const;
export type PinKind = (typeof PIN_KINDS)[number];

/** people/{personId}/pins/{pinId}: a pinned project or task, private to its owner. */
export interface PinDoc {
  kind: PinKind;
  projectId: ProjectId;
  /** Set for task pins, null for project pins. */
  taskId: TaskId | null;
  /** Fractional order key (user's drag order). */
  order: string;
}

/** people/{personId}/contacts/{contactId}: a manually added contact, private to its owner. */
export interface ManualContact {
  name: string;
  phoneE164: string;
  /** Device address-book id, to detect a changed number in the same contact slot. */
  deviceContactId?: string | null;
  /** e.g. "mobile", "work". */
  numberLabel?: string | null;
}

/** RTDB /presence/{taskId}/{personId} */
export interface Presence {
  at: number;
}
