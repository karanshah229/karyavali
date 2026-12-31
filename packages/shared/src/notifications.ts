/**
 * Inbox, push preferences, device tokens and the push payload (M2b: I1, I4,
 * I5; ux-spec 12.2, 12.3, 12.11, 12.16, 16.3; data-model E23, E24, E35, E38).
 *
 * Who writes what:
 * - `people/{pid}/inbox/{itemId}`: written by Functions (dormant people too).
 *   The owner may only flip `readAt` (mark read / unread) and create their own
 *   `number_changed` items (E32, `buildNumberChangedItem`), whose `resolvedAt`
 *   they may also set.
 * - `people/{pid}.inboxUnread`: unread Inbox rows, kept by a Function (tab
 *   badge and the iOS app badge in each push).
 * - `people/{pid}/prefs/main`: the owner (`buildPrefs`, `setPushPref`, ...).
 * - `people/{pid}/devices/{deviceId}`: the owner (`buildDevice`); Functions
 *   delete docs whose token FCM reports as invalid.
 *
 * One Inbox doc is one Inbox row: the server merges unread items about the
 * same task on the same (recipient-local) day into one doc when their types
 * may merge (`MERGEABLE_INBOX_TYPES`), so the client lists docs as rows and
 * the unread counter counts rows. Mentions, replies, assignments, reminders
 * and project events never merge. Once a row is read, a new event starts a
 * new row.
 */
import { accountApproverOf } from './approver';
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import type { BulkJobAction } from './bulkJobs';
import type { PersonId, ProjectId, Role, TaskId } from './types';
import { ContractError } from './validation';

// ---------------------------------------------------------------- inbox types

export const INBOX_TYPES = [
  'assigned',
  'unassigned',
  'unassigned_self',
  'mentioned',
  'replied',
  'commented',
  'status_moved',
  'completed',
  'added_to_project',
  'role_changed',
  'removed_from_project',
  'member_left',
  'owner_transferred',
  'person_joined',
  'due_reminder',
  'number_changed',
  // M3
  'mirror_frozen',
  'moved_project',
  'daily_summary',
  // M4 (all Inbox only): a rule paused (to the Owner), imported tasks assigned to you,
  // your import finished or stopped.
  'rule_paused',
  'import_assigned',
  'import_done',
  'import_stopped',
  // KD-39: someone nudged you to finish a task (nudge.ts).
  'nudged',
  // KD-49: someone nudged you about several tasks of a project at once (one row per person).
  'nudged_tasks',
  // KD-48: a bulk change of several tasks (one row per person; the tasks are listed under it).
  'status_moved_tasks',
  'completed_tasks',
  'assigned_tasks',
  'unassigned_tasks',
  'unassigned_self_tasks',
  'moved_tasks',
  // KD-62: to the person who started it, when a server job (bulkJobs.ts) is done.
  'bulk_job_done',
  // KD-94: to the approver: someone finished a task that waits for them (`_tasks`: a bulk change).
  'approval_asked',
  'approval_asked_tasks',
  // KD-94: you are the approver now, of a project or of a task that waits.
  'approver_changed',
  // KD-94: to those who had finished it.
  'sent_back',
] as const;
export type InboxType = (typeof INBOX_TYPES)[number];

/** P7 switches; also the Android notification channel ids. */
export const PUSH_CATEGORIES = [
  'assignments',
  'mentions',
  'comments',
  'status',
  'reminders',
] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

/** The P7 switch that controls the push for each type; null = Inbox only, never pushed. */
export const INBOX_PUSH_CATEGORY: Readonly<Record<InboxType, PushCategory | null>> = {
  assigned: 'assignments',
  unassigned: null,
  unassigned_self: null,
  mentioned: 'mentions',
  replied: 'mentions',
  commented: 'comments',
  status_moved: 'status',
  completed: 'status',
  added_to_project: 'assignments',
  role_changed: null,
  removed_from_project: null,
  member_left: null,
  owner_transferred: 'assignments',
  person_joined: 'assignments',
  due_reminder: 'reminders',
  number_changed: null,
  mirror_frozen: null,
  moved_project: null,
  // Pushed on its own quiet channel ('digest'), gated by prefs.digest (not a P7 push switch).
  daily_summary: null,
  rule_paused: null,
  import_assigned: null,
  import_done: null,
  import_stopped: null,
  // KD-39: a reminder from the creator, on the Reminders channel and switch.
  nudged: 'reminders',
  // KD-49: the same channel and switch.
  nudged_tasks: 'reminders',
  // KD-48: the same channel and switch as one task.
  status_moved_tasks: 'status',
  completed_tasks: 'status',
  assigned_tasks: 'assignments',
  unassigned_tasks: null,
  unassigned_self_tasks: null,
  // As for one task moved; the result is in the app and the Inbox.
  moved_tasks: null,
  bulk_job_done: null,
  approval_asked: 'assignments',
  approval_asked_tasks: 'assignments',
  approver_changed: 'assignments',
  sent_back: 'status',
};

/** Rows about many tasks whose tap opens the list of those tasks. */
export const TASK_LIST_INBOX_TYPES: readonly InboxType[] = [
  'status_moved_tasks',
  'completed_tasks',
  'assigned_tasks',
  'unassigned_tasks',
  'unassigned_self_tasks',
  'moved_tasks',
  'approval_asked_tasks',
];

/** Unread rows of these types about the same task on the same day merge into one row (12.3). */
export const MERGEABLE_INBOX_TYPES: readonly InboxType[] = [
  'commented',
  'status_moved',
  'completed',
  'unassigned',
  'unassigned_self',
];

/** Inbox "Mentions" filter: mentions of you and replies to your comments. */
export const MENTION_INBOX_TYPES: readonly InboxType[] = ['mentioned', 'replied'];

/**
 * When one event qualifies a person several ways, the strongest reason wins
 * (16.3 dedup): mention > reply > assignment > comment > status. Higher wins.
 */
export const NOTIFY_STRENGTH: Readonly<Partial<Record<InboxType, number>>> = {
  mentioned: 50,
  replied: 40,
  approval_asked: 38,
  sent_back: 36,
  approver_changed: 34,
  assigned: 30,
  commented: 20,
  completed: 10,
  status_moved: 10,
};

export function isInboxType(v: unknown): v is InboxType {
  return (INBOX_TYPES as readonly unknown[]).includes(v);
}

export function isMergeableInboxType(type: InboxType): boolean {
  return MERGEABLE_INBOX_TYPES.includes(type);
}

/** Data the sentence needs, captured when the event happened (titles may change later). */
export interface InboxMeta {
  taskTitle?: string | null;
  /** e.g. "HOME-12"; null while pending. */
  shortId?: string | null;
  projectName?: string | null;
  /** status_moved / completed: the new Status name. */
  statusName?: string | null;
  /** added_to_project / role_changed: the role given. */
  role?: Role | null;
  /** added_to_project: open tasks in the project at the time. */
  openTaskCount?: number | null;
  /** due_reminder: which sentence ("due today", "due at {time}", "due tomorrow"). */
  reminderKind?: ReminderKind | null;
  /** due_reminder: the due instant (ms) the reminder was sent for. */
  dueAtMs?: number | null;
  dueHasTime?: boolean | null;
  /**
   * person_joined / number_changed: the person the item is about. approver_changed: the approver
   * who can't approve, so that you, the Owner, do.
   */
  personId?: PersonId | null;
  /**
   * person_joined: how many of the actor's tasks / projects they can now see. KD-49 nudged_tasks:
   * how many tasks you were nudged about (`taskTitle` is the task's title when it is 1).
   * KD-48 *_tasks: how many of your tasks changed.
   */
  taskCount?: number | null;
  /**
   * KD-59 unassigned_tasks: the actor took you off some of them and themselves off others (you made
   * those), so the row only says that the assignees changed.
   */
  mixed?: boolean | null;
  /** KD-49 nudged_tasks: you are not a member of the project (tap opens My Tasks, not J3). */
  taskOnly?: boolean | null;
  /** KD-61 nudged_tasks about selected tasks: they are listed under the row (tap opens the list). */
  taskList?: boolean | null;
  /** KD-94 completed, completed_tasks: they waited for approval, and this approved them. */
  approved?: boolean | null;
  /** KD-91 nudged, nudged_tasks: they wait for your approval (all of them). */
  toApprove?: boolean | null;
  /** KD-94 approver_changed: named on an account, for this many projects (`projectName` is one). */
  projectCount?: number | null;
  /** number_changed (app-written): the person and numbers, own contact only. */
  oldPhoneE164?: string | null;
  newPhoneE164?: string | null;
  contactName?: string | null;
  // M3
  /** mirror_frozen: why the Linked task stopped updating. */
  frozenReason?: 'deleted' | 'no_access' | null;
  /** KD-62 bulk_job_done: tasks that stayed as they were (listed under the row). */
  failedCount?: number | null;
  jobAction?: BulkJobAction | null;
  /** moved_project, moved_tasks: the project the task moved to (projectName is the old one). */
  toProjectName?: string | null;
  /** status_moved / completed sent to the adder of a Linked task (A49). */
  viaLinkedTask?: boolean | null;
  /** daily_summary counts and titles (digest.ts). */
  dueToday?: number | null;
  overdue?: number | null;
  updates?: number | null;
  /** KD-91: tasks that wait for your approval. */
  approvals?: number | null;
  overdueTitles?: string[] | null;
  todayTitles?: string[] | null;
  dateKey?: string | null;
  /** daily_summary: the local time it was made for ("Daily summary · 8:00"). */
  digestTime?: string | null;
  // M4
  /**
   * assigned / status_moved / completed made by a rule, and rule_paused: the
   * rule ("Automation "{rule}""; the row shows the zap tile, `actorIds` is empty).
   */
  ruleName?: string | null;
  ruleId?: string | null;
  /** rule_paused: why (automation.ts RulePauseCode) and the removed thing's name. */
  pausedCode?: string | null;
  pausedLabel?: string | null;
  /** import_*: the job, the file and counts. `taskCount` = tasks assigned to you (import_assigned). */
  importId?: string | null;
  fileName?: string | null;
  written?: number | null;
  total?: number | null;
  skipped?: number | null;
}

export type ReminderKind = 'due_today' | 'due_at_time' | 'due_tomorrow';

/** The latest event merged into a row (mixed rows: "3 updates on {task}" + its sentence). */
export interface InboxLast {
  type: InboxType;
  actorId: PersonId | null;
  meta: InboxMeta;
}

/**
 * people/{pid}/inbox/{itemId}: one Inbox row. List with
 * `INBOX_QUERIES.all` / `INBOX_QUERIES.mentions` (newest first).
 */
export interface InboxItem<TS = unknown> {
  /** Type of the latest event in the row. */
  type: InboxType;
  /** Distinct types merged into the row; one entry for unmerged rows. */
  types: InboxType[];
  /** Events merged into this row (1 for unmerged rows). */
  count: number;
  mergeable: boolean;
  projectId: ProjectId | null;
  taskId: TaskId | null;
  /** Latest comment (comment, mention and reply rows): tap scrolls to it. */
  commentId: string | null;
  /** People who caused the events, newest first, distinct (max 10). Empty for system rows. */
  actorIds: PersonId[];
  /** Latest comment's first 100 characters, mentions as "@Name" (sender-side names). */
  excerpt: string | null;
  /** `{taskId or projectId}_{YYYY-MM-DD}` in the recipient's time zone. */
  groupKey: string;
  meta: InboxMeta;
  last: InboxLast;
  /** Time of the latest event; the Inbox orders by it. */
  createdAt: TS;
  /** Time of the first event in the row. */
  firstAt: TS;
  /** null = unread. The owner toggles it. */
  readAt: TS | null;
  /** number_changed only: set by the app once P8 was confirmed (the row then stops reopening P8). */
  resolvedAt?: TS | null;
  /** Server bookkeeping (trigger retries never add an event twice). */
  eventIds?: string[];
}

/** Max actors kept on a merged row. */
export const INBOX_MAX_ACTORS = 10;
/** Max characters of a comment excerpt in the Inbox and in pushes (12.16). */
export const EXCERPT_LIMIT = 100;
/** Inbox page size (12.3). */
export const INBOX_PAGE_SIZE = 50;

/** Comment excerpt: whitespace collapsed, first EXCERPT_LIMIT characters with an ellipsis. */
export function excerptOf(text: string, limit = EXCERPT_LIMIT): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/** Calendar date `YYYY-MM-DD` of an instant in an IANA time zone (falls back to UTC). */
export function localDayKey(ms: number, timeZone: string): string {
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
  try {
    return fmt(timeZone);
  } catch {
    return fmt('UTC');
  }
}

/** Inbox groupKey: the task (or the project for project events) and the recipient-local day. */
export function inboxGroupKey(
  subject: { taskId?: string | null; projectId?: string | null },
  ms: number,
  timeZone: string,
): string {
  const id = subject.taskId || subject.projectId || 'none';
  return `${id}_${localDayKey(ms, timeZone)}`;
}

/** Badge text for the Inbox tab: none at 0, "99+" above 99. */
export function inboxBadgeLabel(unread: number | null | undefined): string | null {
  if (!unread || unread <= 0) return null;
  return unread > 99 ? '99+' : String(unread);
}

/** Mark an Inbox row read (now) or unread (null). The only field the owner may change. */
export function setInboxRead<TS = ServerTimeMarker>(
  read: boolean,
  now?: TS,
): { readAt: TS | null } {
  return { readAt: read ? serverTimeOr(now) : null };
}

/** Is this row about an event that happened before the person signed up (welcome card, E31)? */
export function isBeforeClaim(
  item: { createdAt: { toMillis(): number } | null },
  claimedAt: { toMillis(): number } | null | undefined,
): boolean {
  return !!item.createdAt && !!claimedAt && item.createdAt.toMillis() < claimedAt.toMillis();
}

/**
 * The app files its own "{name}'s number changed. Review" row (F9 "Decide
 * later", E32). Create it at `people/{me}/inbox/{numberChangedItemId(...)}`.
 */
export function buildNumberChangedItem<TS = ServerTimeMarker>(
  input: {
    personId: PersonId;
    contactName: string | null;
    oldPhoneE164: string;
    newPhoneE164: string;
    timeZone: string;
    nowMs: number;
  },
  now?: TS,
): InboxItem<TS> {
  if (!input.personId) throw new ContractError('required', 'personId');
  const t = serverTimeOr(now);
  const meta: InboxMeta = {
    personId: input.personId,
    contactName: input.contactName,
    oldPhoneE164: input.oldPhoneE164,
    newPhoneE164: input.newPhoneE164,
  };
  return {
    type: 'number_changed',
    types: ['number_changed'],
    count: 1,
    mergeable: false,
    projectId: null,
    taskId: null,
    commentId: null,
    actorIds: [],
    excerpt: null,
    groupKey: `number_${input.personId}_${localDayKey(input.nowMs, input.timeZone)}`,
    meta,
    last: { type: 'number_changed', actorId: null, meta },
    createdAt: t,
    firstAt: t,
    readAt: null,
    resolvedAt: null,
  };
}

/** Deterministic id of a number_changed row (one per changed person and new number). */
export function numberChangedItemId(personId: PersonId, newPhoneE164: string): string {
  return `number_${personId}_${newPhoneE164.replace(/\D/g, '')}`;
}

/**
 * English Inbox sentences (16.3) keyed by type; the app owns the final
 * strings and renders names with L2. `{actor}` / `{name}` bold names,
 * `{task}` / `{project}` bold titles, `{n}` a count. Merged rows: same type
 * "{actor} and {n} others ..." (`*_many`), mixed types `mixed`.
 */
export const INBOX_SENTENCES = {
  assigned: '{actor} assigned you {task}',
  unassigned: '{actor} unassigned you from {task}',
  unassigned_self: '{name} unassigned themselves from {task}',
  mentioned: '{actor} mentioned you on {task}',
  replied: '{actor} replied to your comment on {task}',
  commented: '{actor} commented on {task}',
  commented_many: '{actor} and {n} others commented on {task}',
  status_moved: '{actor} moved {task} to {status}',
  completed: '{actor} completed {task}',
  added_to_project: '{actor} added you to {project}',
  role_changed: '{actor} made you a {role} in {project}',
  removed_from_project: '{actor} removed you from {project}',
  member_left: '{name} left {project}',
  owner_transferred: '{actor} made you the owner of {project}',
  person_joined_task: '{name} joined Karyavali and can now see {task}',
  person_joined_project: '{name} joined Karyavali and joined {project}',
  due_today: '{task} is due today',
  due_at_time: '{task} is due at {time}',
  due_tomorrow: '{task} is due tomorrow',
  number_changed: "{name}'s number changed. Review",
  mixed: '{n} updates on {task}',
  // M3
  mirror_frozen_deleted: '{task} stopped updating in {project}: the original was deleted',
  mirror_frozen_no_access:
    '{task} stopped updating in {project}: you can no longer see the original',
  moved_project: '{actor} moved {task} to {project}',
  // KD-62, KD-63 (one row per person; bulk_job_done: to the person who did it, per action)
  moved_tasks: '{actor} moved {n} tasks to {project}',
  bulk_moved: 'Moved {n} tasks to {project}',
  bulk_moved_some: 'Moved {n} of {m} tasks to {project}',
  bulk_copied: 'Copied {n} tasks to {project}',
  bulk_copied_some: 'Copied {n} of {m} tasks to {project}',
  bulk_linked: 'Added {n} tasks to {project}',
  bulk_linked_some: 'Added {n} of {m} tasks to {project}',
  daily_summary: 'Your day: {counts}',
  // M4 (16.3 "M4 Inbox and push sentences"). {rule} = meta.ruleName.
  assigned_by_rule: 'Automation "{rule}" assigned you {task}',
  status_moved_by_rule: 'Automation "{rule}" moved {task} to {status}',
  completed_by_rule: 'Automation "{rule}" completed {task}',
  rule_paused: 'The rule "{rule}" in {project} paused: {reason}',
  import_assigned: '{actor} imported {n} tasks assigned to you into {project}',
  import_done: 'Import finished: {n} tasks in {project}',
  import_done_skipped: 'Import finished: {n} tasks in {project}, {skipped} rows skipped',
  import_stopped: 'The import into {project} stopped. {n} of {m} tasks were added.',
  // KD-39
  nudged: '{actor} nudged you: {task}',
  // KD-49 (one row per person, however many tasks)
  nudged_tasks: '{actor} nudged you about {n} tasks in {project}',
  // KD-61 (tasks of several projects)
  nudged_tasks_mixed: '{actor} nudged you about {n} tasks',
  nudged_tasks_one: '{actor} nudged you about {task} in {project}',
  // KD-91 (meta.toApprove: they wait for your approval)
  nudged_approve: '{actor} nudged you to approve {task}',
  nudged_approve_tasks: '{actor} nudged you to approve {n} tasks',
  // KD-48 (one row per person, however many tasks)
  status_moved_tasks: '{actor} moved {n} tasks to {status}',
  status_moved_tasks_mixed: '{actor} changed the Status of {n} tasks',
  completed_tasks: '{actor} completed {n} tasks',
  assigned_tasks: '{actor} assigned you {n} tasks',
  unassigned_tasks: '{actor} unassigned you from {n} tasks',
  unassigned_tasks_mixed: '{actor} changed the assignees of {n} tasks',
  unassigned_self_tasks: '{actor} unassigned themselves from {n} tasks',
  // KD-94. approver_changed counts the tasks that wait (`_tasks`), names the task when it is about
  // one (`_task`), and names who can't approve when the Owner takes over (`_owner`).
  approval_asked: '{actor} finished {task}. Approve?',
  approval_asked_tasks: '{actor} finished {n} tasks. Approve?',
  approved: '{actor} approved {task}',
  approved_tasks: '{actor} approved {n} tasks',
  sent_back: '{actor} sent back {task}',
  approver_changed: 'You now approve tasks in {project}',
  approver_changed_projects: 'You now approve tasks in {project} and {n} more',
  approver_changed_tasks: '{n} tasks in {project} are waiting for your approval',
  approver_changed_task: '{task} is waiting for your approval',
  approver_changed_owner: "{name} can't approve in {project}. You do.",
} as const;
export type InboxSentenceKey = keyof typeof INBOX_SENTENCES;

/** Inbox queries (single-field or the composite index in firestore.indexes.json). */
export const INBOX_QUERIES = {
  /** I1 "All": newest first, page with limit(INBOX_PAGE_SIZE) + startAfter. */
  all: {
    collection: 'people/{pid}/inbox',
    where: [],
    orderBy: [['createdAt', 'desc']],
  },
  /** I1 "Mentions": mentions and replies, newest first. */
  mentions: {
    collection: 'people/{pid}/inbox',
    where: [['type', 'in', ['mentioned', 'replied']]],
    orderBy: [['createdAt', 'desc']],
  },
  /** "Mark all as read": every unread row (update each with setInboxRead(true)). */
  unread: {
    collection: 'people/{pid}/inbox',
    where: [['readAt', '==', null]],
    orderBy: [],
  },
} as const;

// ---------------------------------------------------------------- prefs

export type ReminderLead = 'at_time' | '1h' | '1d';
export const REMINDER_LEADS: readonly ReminderLead[] = ['at_time', '1h', '1d'];

/** One-time cards the person dismissed (welcome card, notifications-off row...). */
export const DISMISSABLE_CARDS = [
  'welcome',
  'inbox_notifications_off',
  'notifications_priming',
] as const;
export type DismissableCard = (typeof DISMISSABLE_CARDS)[number];

/** people/{pid}/prefs/main (E24). Per account, synced to every phone. */
export interface Prefs<TS = unknown> {
  push: Record<PushCategory, boolean>;
  reminderLead: ReminderLead;
  /** IANA zone from the device (date-only reminders at 9:00 local, Inbox day groups). */
  timeZone: string;
  /** Card id -> when it was dismissed (ms since epoch; the "×" on the Inbox row hides it for 30 days). */
  dismissedCards: Record<string, number>;
  /** M3 daily summary (digest.ts): on by default (KD-42; explicit false is off), 08:00. */
  digest?: { enabled: boolean; time: string };
  /** M3 one-time notices seen for good (E58), e.g. the T18 Linked task warning. */
  seen?: Partial<Record<SeenNotice, boolean>>;
  /** KD-94: who approves in the projects this person owns (`setAccountApprover`); null: nobody. */
  approver?: PersonId | null;
  /** KD-101: where a new task outside a project starts (`setDefaultProject`); null: Personal. */
  defaultProject?: string | null;
  /** KD-98: how past moments are shown (`setTimeStyle`); missing or unknown: 'ago'. */
  timeStyle?: TimeStyle;
  updatedAt: TS;
}

/** Permanent "seen" flags (never come back, unlike dismissedCards). */
export const SEEN_NOTICES = ['linkedTaskWarning'] as const;
export type SeenNotice = (typeof SEEN_NOTICES)[number];

/** Record that a one-time notice was seen (`setDoc(prefsRef, patch, { merge: true })`). */
export function markSeen<TS = ServerTimeMarker>(
  notice: SeenNotice,
  now?: TS,
): { seen: Partial<Record<SeenNotice, boolean>>; updatedAt: TS } {
  if (!SEEN_NOTICES.includes(notice)) throw new ContractError('invalid', 'seen');
  return { seen: { [notice]: true }, updatedAt: serverTimeOr(now) };
}

/** Doc id of the prefs doc. */
export const PREFS_DOC_ID = 'main';
/** Used when a person never saved prefs (the app is India-first). */
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
/** Date-only tasks are reminded at this local time (P7 footnote). */
export const DATE_ONLY_REMINDER_HOUR = 9;

export function defaultPushPrefs(): Record<PushCategory, boolean> {
  return { assignments: true, mentions: true, comments: true, status: true, reminders: true };
}

/** Prefs with defaults filled in, from whatever is stored (or nothing). */
export function resolvePrefs(stored: Partial<Prefs> | null | undefined): {
  push: Record<PushCategory, boolean>;
  reminderLead: ReminderLead;
  timeZone: string;
  dismissedCards: Record<string, number>;
  /** M3; always filled in (optional in the type so older callers still compile). */
  digest?: { enabled: boolean; time: string };
  seen?: Partial<Record<SeenNotice, boolean>>;
  approver?: PersonId | null;
  defaultProject?: string | null;
  timeStyle?: TimeStyle;
} {
  const push = defaultPushPrefs();
  for (const c of PUSH_CATEGORIES) if (stored?.push?.[c] === false) push[c] = false;
  const lead = stored?.reminderLead;
  return {
    push,
    reminderLead: lead && REMINDER_LEADS.includes(lead) ? lead : 'at_time',
    timeZone: isValidTimeZone(stored?.timeZone) ? stored.timeZone : DEFAULT_TIME_ZONE,
    dismissedCards:
      stored?.dismissedCards && typeof stored.dismissedCards === 'object'
        ? stored.dismissedCards
        : {},
    digest: {
      enabled: stored?.digest?.enabled !== false,
      time:
        typeof stored?.digest?.time === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(stored.digest.time)
          ? stored.digest.time
          : '08:00',
    },
    seen: stored?.seen && typeof stored.seen === 'object' ? { ...stored.seen } : {},
    approver: accountApproverOf(stored),
    defaultProject: isProjectId(stored?.defaultProject) ? stored.defaultProject : null,
    timeStyle: isTimeStyle(stored?.timeStyle) ? stored.timeStyle : 'ago',
  };
}

const isProjectId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 && !v.includes('/');

/**
 * KD-101 "Default project": people/{pid}/prefs/main, merged. null is the Personal project, whose id
 * is not stored. The app checks on each use that the person can still add tasks there.
 */
export function setDefaultProject<TS = ServerTimeMarker>(
  projectId: string | null,
  now?: TS,
): { defaultProject: string | null; updatedAt: TS } {
  if (projectId !== null && !isProjectId(projectId))
    throw new ContractError('invalid', 'defaultProject');
  return { defaultProject: projectId, updatedAt: serverTimeOr(now) };
}

/** KD-98 "Show times as": "9 h ago", or "31 Dec 08:20". The first one is the default. */
export const TIME_STYLES = ['ago', 'date'] as const;
export type TimeStyle = (typeof TIME_STYLES)[number];

const isTimeStyle = (v: unknown): v is TimeStyle => (TIME_STYLES as readonly unknown[]).includes(v);

/** KD-98: people/{pid}/prefs/main, merged. */
export function setTimeStyle<TS = ServerTimeMarker>(
  timeStyle: TimeStyle,
  now?: TS,
): { timeStyle: TimeStyle; updatedAt: TS } {
  if (!isTimeStyle(timeStyle)) throw new ContractError('invalid', 'timeStyle');
  return { timeStyle, updatedAt: serverTimeOr(now) };
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** First write of people/{pid}/prefs/main (or a full reset), with the device's zone. */
export function buildPrefs<TS = ServerTimeMarker>(
  input: {
    timeZone: string;
    push?: Partial<Record<PushCategory, boolean>>;
    reminderLead?: ReminderLead;
  },
  now?: TS,
): Prefs<TS> {
  if (!isValidTimeZone(input.timeZone)) throw new ContractError('invalid', 'timeZone');
  const push = { ...defaultPushPrefs(), ...(input.push ?? {}) };
  const lead = input.reminderLead ?? 'at_time';
  if (!REMINDER_LEADS.includes(lead)) throw new ContractError('invalid', 'reminderLead');
  return {
    push,
    reminderLead: lead,
    timeZone: input.timeZone,
    dismissedCards: {},
    updatedAt: serverTimeOr(now),
  };
}

/** Turn one P7 switch on or off (update with merge: `setDoc(ref, patch, { merge: true })`). */
export function setPushPref<TS = ServerTimeMarker>(
  category: PushCategory,
  on: boolean,
  now?: TS,
): { push: Partial<Record<PushCategory, boolean>>; updatedAt: TS } {
  if (!PUSH_CATEGORIES.includes(category)) throw new ContractError('invalid', 'push');
  return { push: { [category]: on }, updatedAt: serverTimeOr(now) };
}

export function setReminderLead<TS = ServerTimeMarker>(
  lead: ReminderLead,
  now?: TS,
): { reminderLead: ReminderLead; updatedAt: TS } {
  if (!REMINDER_LEADS.includes(lead)) throw new ContractError('invalid', 'reminderLead');
  return { reminderLead: lead, updatedAt: serverTimeOr(now) };
}

/** Keep the zone in step with the device (call on app start when it differs). */
export function setTimeZone<TS = ServerTimeMarker>(
  timeZone: string,
  now?: TS,
): { timeZone: string; updatedAt: TS } {
  if (!isValidTimeZone(timeZone)) throw new ContractError('invalid', 'timeZone');
  return { timeZone, updatedAt: serverTimeOr(now) };
}

export function dismissCard<TS = ServerTimeMarker>(
  card: DismissableCard,
  nowMs: number,
  now?: TS,
): { dismissedCards: Record<string, number>; updatedAt: TS } {
  if (!DISMISSABLE_CARDS.includes(card)) throw new ContractError('invalid', 'dismissedCards');
  return { dismissedCards: { [card]: nowMs }, updatedAt: serverTimeOr(now) };
}

// ---------------------------------------------------------------- devices

export const DEVICE_PLATFORMS = ['android', 'ios', 'web'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

/**
 * people/{pid}/devices/{deviceId}: one doc per installed app (deviceId is a
 * random id the app keeps in its storage). Re-write on token refresh; delete
 * on sign-out. Functions delete docs whose token FCM rejects.
 */
export interface DeviceDoc<TS = unknown> {
  token: string;
  platform: DevicePlatform;
  appVersion: string | null;
  createdAt: TS;
  updatedAt: TS;
}

export const DEVICE_TOKEN_MAX = 4096;

export function buildDevice<TS = ServerTimeMarker>(
  input: { token: string; platform: DevicePlatform; appVersion?: string | null },
  now?: TS,
): DeviceDoc<TS> {
  if (typeof input.token !== 'string' || !input.token || input.token.length > DEVICE_TOKEN_MAX)
    throw new ContractError('invalid', 'token');
  if (!DEVICE_PLATFORMS.includes(input.platform)) throw new ContractError('invalid', 'platform');
  const t = serverTimeOr(now);
  return {
    token: input.token,
    platform: input.platform,
    appVersion: input.appVersion ?? null,
    createdAt: t,
    updatedAt: t,
  };
}

// ---------------------------------------------------------------- push payload

/**
 * FCM `data` of every push (E35); all values are strings (FCM data rule).
 * Tap: open the Inbox tab with the target pushed and mark `inboxId` read.
 */
export interface PushData {
  inboxId: string;
  type: InboxType;
  projectId: string;
  /** '' when the row is not about a task. */
  taskId: string;
  commentId: string;
  /** Unread Inbox rows after this event (iOS app badge; Android ignores). */
  badge: string;
  /** Android group / iOS thread: the task id ('' for project events). */
  threadId: string;
  /** Android channel id = the P7 category. */
  channelId: PushCategory;
}

/**
 * Status and Completed pushes for a task replace each other on the device
 * (E38): iOS apns-collapse-id and Android notification tag. Others are unique.
 */
export function pushCollapseId(type: InboxType, taskId: string | null): string | null {
  return (type === 'status_moved' || type === 'completed') && taskId ? `status-${taskId}` : null;
}
