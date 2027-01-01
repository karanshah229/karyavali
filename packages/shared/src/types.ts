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
  /** Unread Inbox rows (M2b), kept by the onInboxWrite Function: tab badge, iOS app badge. */
  inboxUnread?: number;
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
  /**
   * KD-41 Default assignee of new tasks: `'creator'` (whoever creates the task), a personId
   * in `memberIds`, or null / missing for none. Owner-written; a Function clears a person
   * who leaves the project. Subtasks don't use it.
   */
  defaultAssignee?: DefaultAssignee | null;
  /**
   * KD-94 Approver (approver.ts): a personId, `'none'` (no approver here, whatever the Owner's
   * account says), or null / missing for "Same as my account". Owner-written. It stays when that
   * person leaves: the Owner approves then.
   */
  approver?: PersonId | null;
  /** Server-written: the Owner's account setting, where members can read it. */
  ownerApprover?: PersonId | null;
  /** Server-written: people in `memberIds` who can't approve (Viewers, not on Karyavali yet). */
  cannotApprove?: PersonId[];
  /**
   * M4 custom fields (ux-spec E63, fields.ts): fieldId -> definition. Owner-written;
   * deleted ones keep their entry with `deletedAt` so ids are never reused and
   * History can still name them.
   */
  fieldDefs?: Record<string, FieldDef<TS>>;
  /** M4, server-written: rules of this project that are on and not paused (E73 gate). */
  activeRuleCount?: number;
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

// ---------------------------------------------------------------- M4 custom fields

/** Field types (ux-spec 12B.2, A71): five, final. */
export const FIELD_TYPES = ['text', 'number', 'date', 'select', 'yesno'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** One option of a Select field (ordered, no colour). */
export interface FieldOption {
  id: string;
  name: string;
}

/** projects/{p}.fieldDefs[fieldId] (E63). `type` never changes after create. */
export interface FieldDef<TS = TimestampLike> {
  name: string;
  type: FieldType;
  /** Select only (1–20, ordered); [] for other types. */
  options: FieldOption[];
  /** Fractional order key (J18 order = T3 row order = Table column order). */
  order: string;
  createdAt: TS;
  /** Soft delete: the entry stays so the id is never reused and History keeps the name. */
  deletedAt: TS | null;
}

/**
 * A stored field value (E64): text string (≤ 500), number, date `YYYY-MM-DD`
 * (floating day), select option id, yes/no boolean. Absent = empty
 * (Yes or no absent = No).
 */
export type FieldValue = string | number | boolean;

/**
 * Where a task came from, when it was not made by a person in the app
 * (create-only). `template` is client-set on starter tasks; `import` is
 * server-set by the import job. Neither starts rules (E73).
 */
export const TASK_ORIGINS = ['import', 'template'] as const;
export type TaskOrigin = (typeof TASK_ORIGINS)[number];

/**
 * Who made a write, as far as rules care (12B.7 "Whose changes start
 * rules"). Only `person` starts rules; see automation.ts `writeOriginOf`.
 */
export const WRITE_ORIGINS = [
  'person',
  'rule',
  'import',
  'recurrence',
  'mirror',
  'move',
  'template',
  'bulk',
  'system',
] as const;
export type WriteOrigin = (typeof WRITE_ORIGINS)[number];

/**
 * Server stamp on a task write that was not a person's own change (M4):
 * a rule run (`rule`) or one settings action that changes many tasks
 * (`bulk`: J6 delete-and-move, J7 type change, tag / field / option clean-up,
 * "Remove and unassign", P8 number moves). `id` is unique per write, so the
 * trigger can tell that this write set it. Clients can never write it.
 */
export interface ServerWriteStamp {
  kind: 'rule' | 'bulk' | 'system';
  id: string;
  /** rule: the rule and its run (History actor "Automation "{ruleName}""). */
  ruleId?: string | null;
  runId?: string | null;
  ruleName?: string | null;
  /** rule: the person whose change started the rule (treated as the actor for notifications). */
  causeActorId?: string | null;
  /** rule: the trigger event of the cause write, and what kind of change it was. */
  causeEventId?: string | null;
  causeType?: string | null;
  /** rule, moved_to trigger: the status name ("After {name} moved this to {status}"). */
  causeStatusName?: string | null;
  /** bulk: which settings action (status_deleted, status_retyped, tag_deleted, ...). */
  reason?: string | null;
}

export const MEMBER_STATES = ['active', 'pending'] as const;
export type MemberState = (typeof MEMBER_STATES)[number];
/** How a member joined. `import` (M4): an import with "Add these people to {project}" on (server-written). */
export const MEMBER_VIA = ['invite', 'assignment', 'creator', 'import'] as const;
export type MemberVia = (typeof MEMBER_VIA)[number];

/** projects/{projectId}/members/{personId} (doc id = personId). */
export interface Member<TS = TimestampLike> {
  role: Role;
  /** pending = the person is not on Karyavali yet; onMemberWrite / sign-up make it active. */
  state: MemberState;
  addedBy: PersonId;
  addedAt: TS;
  via: MemberVia;
  /** "Add as a Member": the task being assigned (gets an `added_to_project` History entry). */
  viaTaskId?: string | null;
  /** Set on role changes (M2); the History actor for onMemberWrite. */
  lastModifiedBy?: PersonId;
  updatedAt?: TS;
}

/**
 * projects/{projectId}/taskPeople/{personId} (KD-103): someone who was assigned a task and is not a
 * member. Written and read by Functions only. It gives no right to read the project or its tasks:
 * rules and queries never look here, and these people are never in `memberIds`. `out` stays, so that
 * an assignment event from before the removal can't bring them back.
 */
export interface TaskPerson<TS = TimestampLike> {
  personId: PersonId;
  state: 'in' | 'out';
  at: TS;
  /** Who assigned or removed them (themselves when they left); null when nobody is known. */
  by: PersonId | null;
  /** The task they were assigned (`in`). */
  taskId: TaskId | null;
  /** `backfill`: had a task when KD-103 went live. The undo of the backfill takes these out. */
  via: 'assignment' | 'number_change' | 'backfill';
}

export interface Completion<TS = TimestampLike> {
  mode: CompletionMode;
  /** personId -> when they marked it done. */
  doneBy: Record<PersonId, TS>;
  /** KD-91: personId -> the attachment they finished with. Without `doneBy` it is on its way. */
  photos?: Record<PersonId, string>;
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

/** Why a Linked task stopped updating (ux-spec E43). */
export const FROZEN_REASONS = ['deleted', 'no_access'] as const;
export type FrozenReason = (typeof FROZEN_REASONS)[number];

/**
 * What a Linked task (mirror) shows of its original (ux-spec E42, A43): the
 * original's title, status name and type, due date, short ID, and its
 * project's name and colour. Never assignees, notes, tags or priority.
 * Written by a Function; the client writes a provisional copy on create.
 */
export interface MirrorSnapshot<TS = TimestampLike> {
  title: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  dueAt: TS | null;
  dueHasTime: boolean;
  /** Floating `YYYY-MM-DD` when the due date has no time (E60). */
  dueDate: string | null;
  /** e.g. "WORK-4"; null while the original's number is pending. */
  shortId: string | null;
  projectName: string;
  projectColor: string | null;
  /** The original or its project is archived (A50). */
  archived: boolean;
  updatedAt: TS;
}

/** Weekdays as stored in a repeat (and used in testIDs). Monday first. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const RECURRENCE_FREQS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceFreq = (typeof RECURRENCE_FREQS)[number];

/** The rule part of a repeat (T21/T22), as chosen by the person. */
export interface RecurrenceRule {
  freq: RecurrenceFreq;
  /** Every n days/weeks/months/years, 1–99. */
  interval: number;
  /** Weekly: the days (at least one). Other frequencies: []. */
  byWeekday: Weekday[];
  /** Monthly: "On day 5" (`day`) or "On the first Friday" (`weekday`). */
  monthMode: 'day' | 'weekday';
  ends: {
    type: 'never' | 'on' | 'after';
    /** `YYYY-MM-DD` (inclusive) for `on`. */
    on: string | null;
    /** For `after`: total number of tasks, this one counting as the first. */
    count: number | null;
  };
  /** Count from the due date (fixed schedule) or from the completion date. */
  basis: 'due' | 'completion';
  /** IANA zone the dates are counted in (the phone that set the repeat, A68). */
  tz: string;
}

/**
 * A task's repeat (E6, ux-spec E53). The rule plus anchors taken from the due
 * date when the repeat was set (so "the 31st" returns after a short month and
 * "9:00" survives daylight saving), and series bookkeeping written by the
 * Function (`nextTaskId`, `lastOne`).
 */
export interface Recurrence extends RecurrenceRule {
  anchor: {
    /** Day of month 1–31 (monthly day mode, yearly). */
    day: number | null;
    /** Month 1–12 (yearly). */
    month: number | null;
    /** Monthly weekday mode: 1–4, or -1 for "last". */
    week: number | null;
    /** Monthly weekday mode: the weekday. */
    weekday: Weekday | null;
    /** Wall-clock `HH:mm` of a timed due date, else null. */
    time: string | null;
    /**
     * KD-86, `YYYY-MM-DD`: the schedule day this task stands for, while it has no due date. The next
     * one is counted from it. Kept by onTaskWrite.
     */
    on?: string | null;
  };
  /** Same for every task of the series (the first task's id). */
  seriesId: string;
  /** 0 for the first task of the series. */
  index: number;
  /** Server: the next task once it was created (completing again creates nothing). */
  nextTaskId: string | null;
  /** Server: the series ended at this task ("This was the last one"). */
  lastOne: boolean;
  /** The task this one was created after (null for the first). */
  previousTaskId: string | null;
  previousShortId: string | null;
}

/** KD-94: the last time the approver sent a task back. */
export interface SentBack<TS = TimestampLike> {
  by: PersonId;
  at: TS;
  reason: string | null;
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
  /** KD-94: a personId, `'none'`, or null / missing for "Same as the project" (approver.ts). */
  approver?: PersonId | null;
  /** KD-94: who chose it: the task's creator may only change their own choice. */
  approverBy?: PersonId | null;
  /**
   * Server-written (KD-91): whose approval it waits for; absent when it waits for nobody, is
   * archived or deleted. Only to find those tasks: `waitingApprover` (approver.ts) decides.
   */
  waitingFor?: PersonId;
  /** KD-94: shown until the task is finished again; a Function clears it when it is done. */
  sentBack?: SentBack<TS> | null;
  /** KD-91: finishing takes a new photo (photos.ts). */
  needsPhoto?: boolean;
  creatorId: PersonId;
  startAt?: TS | null;
  /** false = date-only start (time part ignored). */
  startHasTime?: boolean;
  dueAt?: TS | null;
  /** false = date-only due date; reminders fire at a default local time. */
  dueHasTime?: boolean;
  parentId?: TaskId | null;
  ancestorIds?: TaskId[];
  /**
   * KD-77: everyone assigned to a task above this one (sorted); absent = nobody. They may read
   * this task, nothing more: it is not assigned to them. The app writes it on create
   * (`inheritedIdsOf`), onTaskWrite keeps it right after that.
   */
  inheritedIds?: PersonId[];
  checklist?: ChecklistItem[];
  /** M4 custom field values, fieldId -> value (E64, fields.ts). Editors (Owner, Member) only. */
  fields?: Record<string, FieldValue>;
  blockedByIds?: TaskId[];
  /** Blockers not done yet (subset of blockedByIds), maintained by a Function (M2). */
  openBlockerIds?: TaskId[];
  openBlockerCount?: number;
  /** Server-written (M2): live direct subtasks, and how many are in a Done status (ux-spec E14). */
  subtaskCount?: number;
  subtaskDoneCount?: number;
  /** Server-written (M3): total minutes of live time entries. */
  timeLoggedMinutes?: number;
  /** Server-written (M3): minutes per person, for T20's per-person lines. */
  timeByPerson?: Record<PersonId, number>;
  coverAttachmentId?: string | null;
  /** M3 repeat (E53); null = does not repeat. */
  recurrence?: Recurrence | null;
  /**
   * Server-written (KD-86), on a finished repeating task without a due date: when its next one is
   * made (the start of that day in the repeat's zone), and when it was finished. Null when nothing
   * is waiting.
   */
  nextRepeatAt?: TS | null;
  nextRepeatFrom?: TS | null;
  /** Server-written (KD-86): the due date taken off by functions/src/tasks/repeat-dates.ts, for its undo. */
  dueBeforeRepeat?: {
    dueAt: TS;
    dueHasTime: boolean;
    dueDate: string | null;
    /** `recurrence.anchor.on` before. */
    on: string | null;
  } | null;
  /**
   * Floating calendar day `YYYY-MM-DD` of a date-only due date (E60). Kept by
   * onTaskWrite from `dueAt` (its UTC date) when `dueHasTime` is false; null
   * for timed or no due date. Compare date-only dues by this, never by instant.
   */
  dueDate?: string | null;
  /** Same for the start date. */
  startDate?: string | null;
  archived: boolean;
  /** Soft delete. Always present (null when live) so `deletedAt == null` queries match. */
  deletedAt?: TS | null;
  /**
   * Server-written: id of the ancestor whose deletion also deleted this task,
   * so restoring that ancestor restores exactly these descendants.
   */
  deletedWith?: TaskId | null;
  /** Server-written integrity note, e.g. a rejected parent change that would form a cycle. */
  /**
   * Server-written note about the last Function correction: `parent_cycle` =
   * a parent change was reverted; `completed_by_all` = the Function moved the
   * task to Done because its completion became complete (M2).
   */
  serverNote?: {
    code:
      | 'parent_cycle'
      | 'completed_by_all'
      | 'member_removed'
      | 'number_changed'
      // KD-94: someone who is not the approver put it in a Done Status; it was put back.
      | 'approval_needed'
      // M3 Linked tasks: moved to follow the original; refused or duplicate on sync;
      // now shows the original's next repeat.
      | 'mirror_synced'
      | 'mirror_denied'
      | 'mirror_duplicate'
      | 'mirror_followed_repeat';
    at: TS;
    /** number_changed: the person replaced and their replacement. */
    fromPersonId?: PersonId;
    toPersonId?: PersonId;
  } | null;
  /**
   * Server-written (M2b, E25): person -> the due instant (ms) their reminder
   * was sent for. A changed `dueAt` no longer matches, so it re-arms.
   */
  remindedFor?: Record<PersonId, number>;
  /** Server-written (M2b): everyone who has commented (decision #7 recipients). */
  commenterIds?: PersonId[];
  createdAt: TS;
  updatedAt: TS;
  lastModifiedBy: PersonId;
  /** KD-48: the last bulk change that wrote this task (bulk.ts). Makes no History entry. */
  bulkId?: string | null;
  // Linked task (mirror) fields, M3 (see mirrors.ts).
  source?: TaskSource;
  linkState?: LinkState;
  /** Why it stopped updating; null while live (E43). */
  frozenReason?: FrozenReason | null;
  frozenAt?: TS | null;
  snapshot?: MirrorSnapshot<TS>;
  /** Server-written on an original: its live Linked tasks ("Also shown in {n} other projects"). */
  mirrorCount?: number;
  // Move to project (M3, see move.ts).
  /** Tombstone left on the old path: where the task went. Tombstones are never edited. */
  movedTo?: TaskSource | null;
  movedAt?: TS | null;
  /** Server: set on the moved task (and its subtasks) in the new project. */
  movedFrom?: (TaskSource & { at: TS }) | null;
  /** Old short IDs ("WORK-4"), so Search "Go to WORK-4" still finds it (E59). */
  previousShortIds?: string[];
  // Make a copy (M3, see copy.ts).
  /** The original this task was copied from (create only); the Function adds the Clones pair. */
  copyOf?: TaskSource | null;
  // M4
  /** Create-only provenance: starter task of a template, or imported (never starts rules). */
  origin?: TaskOrigin | null;
  /** origin `template`: the template's name ("created this from the template {template}"). */
  templateName?: string | null;
  /** origin `import`: the original ID from the file (Jira key or Karyavali ID), ≤ 32 (E78). */
  importRef?: string | null;
  /**
   * Server: set on a repeat-created task (M3), and on a copy made by a server job (KD-63: the job
   * tells the assignees, in one row).
   */
  serverOrigin?: 'recurrence' | 'copy_job' | null;
  /** Server: stamp of the latest rule or bulk write (never client-written). */
  serverWrite?: ServerWriteStamp | null;
}

/**
 * Fixed reaction set (F5), stored as these keys; the app shows `REACTION_EMOJI`.
 * Array order is the picker order.
 */
export const REACTION_KEYS = [
  'thumbs_up',
  'heart',
  'laugh',
  'party',
  'surprised',
  'thanks',
] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];
export const REACTION_EMOJI: Readonly<Record<ReactionKey, string>> = {
  thumbs_up: '👍',
  heart: '❤️',
  laugh: '😂',
  party: '🎉',
  surprised: '😮',
  thanks: '🙏',
};

/**
 * projects/{p}/tasks/{t}/comments/{commentId} (M2, see comments.ts).
 *
 * - `body` holds mentions as `<@personId>` tokens, rendered with the viewer's
 *   own name for that person (L2); `mentionIds` = the ids in the body.
 * - Threads are one level: a reply's `parentCommentId` is a top-level comment.
 * - Edit sets `editedAt`; delete is a soft delete (`deletedAt`). The body is
 *   kept for History; the app shows "Comment deleted".
 * - `reactions` is keyed by person: personId -> reaction keys. Each person
 *   changes only their own entry.
 */
export interface Comment<TS = TimestampLike> {
  authorId: PersonId;
  body: string;
  parentCommentId: string | null;
  mentionIds: PersonId[];
  reactions: Record<PersonId, ReactionKey[]>;
  /** Files attached from the composer (M2b, E17), max 4; each is also in the task's grid. */
  attachmentIds?: string[];
  createdAt: TS;
  editedAt: TS | null;
  deletedAt: TS | null;
  updatedAt: TS;
  lastModifiedBy: PersonId;
}

/** Relations (glossary): the stored type of one side; the other task stores the inverse. */
export const RELATION_TYPES = [
  'blocked_by',
  'blocks',
  'relates_to',
  'clones',
  'cloned_by',
] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

/**
 * projects/{p}/tasks/{t}/links/{relationId} (M2, see relations.ts). One doc
 * per pair of tasks on each side; id = relationDocId(otherProjectId, otherTaskId).
 * The client writes one side; onRelationWrite writes the inverse on the other
 * task and maintains blockedByIds / openBlockerIds / openBlockerCount.
 * Removal is a soft delete (`deletedAt`). When the other task is deleted the server sets
 * `deletedAt` too, until it is restored (KD-85).
 */
export interface Relation<TS = TimestampLike> {
  type: RelationType;
  otherProjectId: ProjectId;
  otherTaskId: TaskId;
  createdBy: PersonId;
  createdAt: TS;
  deletedAt: TS | null;
  /** Server-written, on a deleted task only: a restore brings the other side back (KD-85). */
  otherSideHidden?: true;
  updatedAt: TS;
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
  // M2: "{actor} added {name} to the project" (Add as a Member) and "{name} joined Karyavali".
  'added_to_project',
  'person_joined',
  // M2b: "{actor} moved this from {name}'s old number to the new one" (reassignPerson).
  'person_reassigned',
  // M3 Linked tasks. On the original: mirror_added / mirror_removed (never naming the other
  // project, A48). On the Linked task: mirror_added, mirror_synced (followed the original's
  // status type), mirror_frozen, mirror_resumed, mirror_followed_repeat.
  'mirror_added',
  'mirror_removed',
  'mirror_synced',
  'mirror_frozen',
  'mirror_resumed',
  'mirror_followed_repeat',
  // M3 Make a copy (replaces the two link_added entries of the Clones pair).
  'copied_from',
  'copy_made',
  // M3 Time spent.
  'time_logged',
  'time_edited',
  'time_deleted',
  // M3 Repeats.
  'recurrence_set',
  'recurrence_changed',
  'recurrence_stopped',
  'recurrence_spawned',
  'created_from_recurrence',
  // M4: a field or option deleted (values cleared), imported, starter task of a template.
  'field_deleted',
  'field_option_deleted',
  // KD-94
  'approver_changed',
  'sent_back',
  'task_imported',
  'created_from_template',
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/**
 * projectCards/{projectId} (M2, ux-spec E13): a Function-maintained projection
 * of a project for people with task-only access, who cannot read the project.
 * Readable by everyone in `accessIds` (members and task-only people).
 */
export interface ProjectCard<TS = TimestampLike> {
  name: string;
  key: string;
  color: string | null;
  avatar: string | null;
  columns: Column[];
  tags: Record<string, Tag>;
  deletedColumns: Record<string, DeletedColumn>;
  /** M4 (E65): live field definitions, so task-only people can show field rows in T3. */
  fieldDefs?: Record<string, FieldDef<TS>>;
  archived: boolean;
  personal: boolean;
  ownerId: PersonId;
  memberIds: PersonId[];
  /** KD-94: as on the project. */
  approver?: PersonId | null;
  ownerApprover?: PersonId | null;
  cannotApprove?: PersonId[];
  /** Non-members who are assignees or responsible on a live task. */
  taskAccessIds: PersonId[];
  /**
   * KD-103: non-members who are in the project with "Own tasks only", also without a task, until
   * they are removed or leave. Missing on cards written before KD-103.
   */
  taskPeopleIds?: PersonId[];
  /** memberIds + taskAccessIds + taskPeopleIds (rules read this). */
  accessIds: PersonId[];
  updatedAt: TS;
}

/** KD-41: the stored value meaning "Whoever creates the task". */
export const DEFAULT_ASSIGNEE_CREATOR = 'creator';
/**
 * A project's Default assignee: `DEFAULT_ASSIGNEE_CREATOR` (whoever creates the task) or the
 * personId of one of the project's people (a string either way).
 */
export type DefaultAssignee = PersonId;

/** Project History (projects/{p}/audit/{eventId}, M2): membership events, server-written. */
export const PROJECT_AUDIT_EVENT_TYPES = [
  'member_added',
  'member_role_changed',
  'member_joined',
  'member_removed',
  'member_left',
  // KD-103: assigned a task, so in the project with "Own tasks only".
  'task_person_added',
  'owner_transferred',
  'default_completion_changed',
  // KD-41
  'default_assignee_changed',
  // KD-94
  'approver_changed',
  // M4 (16.3 "Project history"; the Owner's "Fields and rules" filter in J13).
  'field_added',
  'field_renamed',
  'field_deleted',
  'field_option_added',
  'field_option_renamed',
  'field_option_deleted',
  'rule_added',
  'rule_changed',
  'rule_enabled',
  'rule_disabled',
  'rule_deleted',
  'rule_paused',
  'tasks_imported',
  'project_from_template',
] as const;
export type ProjectAuditEventType = (typeof PROJECT_AUDIT_EVENT_TYPES)[number];

/** projects/{p}/audit/{eventId}: same envelope as task History. */
export interface ProjectAuditEvent<TS = TimestampLike> {
  at: TS;
  actorId: PersonId | null;
  actorKind: AuditActorKind;
  type: ProjectAuditEventType;
  field: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
}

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

/** RTDB /presence/{presenceKey}/{personId}/{connectionId} (see presence.ts). */
export interface Presence {
  at: number;
}

/**
 * projects/{p}/tasks/{t}/timeLogs/{logId} (M3, B13; see timeLogs.ts). Soft
 * delete only; the author edits and deletes their own entries.
 */
export interface TimeLog<TS = TimestampLike> {
  personId: PersonId;
  /** 1–10080 (at most 7 days per entry, D10b; 1 day = 24 h). */
  minutes: number;
  note: string | null;
  /** The day the work was done, `YYYY-MM-DD` on the author's phone (today or earlier). */
  workDate: string;
  createdAt: TS;
  updatedAt: TS;
  deletedAt: TS | null;
  lastModifiedBy: PersonId;
}

/** people/{pid}/groups/{groupId} (M3, G4; see groups.ts). Private to its owner. */
export interface Group<TS = TimestampLike> {
  name: string;
  /** At most 50 people (A66). */
  memberPersonIds: PersonId[];
  createdAt: TS;
  updatedAt: TS;
}
