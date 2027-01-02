/**
 * Pure Inbox logic (ux-spec 12.3, 16.3): what each kind says, day sections with one row per task,
 * relative and spoken times, tap targets and the screen-reader label. The server already merges some
 * unread items about one task into one doc (shared notifications.ts); the app merges the rest.
 */
import {
  MENTION_INBOX_TYPES,
  stripMarkdown,
  TASK_LIST_INBOX_TYPES,
  type InboxItem,
  type InboxMeta,
  type InboxType,
  type TimestampLike,
} from '@karyavali/shared';

import { pausedReason } from '@/features/rules/domain/rule-draft';
import { fmt, formatDayMonth, formatNumber, formatWeekday, plural } from '@/i18n';

import { IS } from '../strings';

/** An Inbox row as the app reads it (people/{pid}/inbox/{id}). */
export type InboxDoc = InboxItem<TimestampLike> & {
  id: string;
  /** Local change not acknowledged yet (mark read offline). */
  pending: boolean;
};

/**
 * A row of the list (KD-104): everything about one task in one day section. It reads as its newest
 * doc, so times, pictures and targets work as for a single one; `parts` are all its docs, newest first.
 */
export type InboxEntry = InboxDoc & {
  parts: readonly InboxDoc[];
  /** In "For you": the id of the newest doc that waits for me. The row always says that one. */
  reason?: string;
};

export type InboxFilter = 'all' | 'unread' | 'mentions';

export type Segment = { text: string; bold: boolean };

/** Where a tap goes (12.3 Interactions). */
export type InboxTarget =
  | { kind: 'task'; projectId: string; taskId: string; commentId: string | null }
  | { kind: 'project'; projectId: string }
  /** KD-49 nudge about several tasks: J3 with the People filter set to me. */
  | { kind: 'project-mine'; projectId: string }
  /** KD-48: a bulk change → the list of those tasks. */
  | { kind: 'task-list'; itemId: string }
  /** M4: a paused rule → J21 (Owner); a stopped import → P13 with "Try again". */
  | { kind: 'rule'; projectId: string; ruleId: string }
  | { kind: 'import'; importId: string }
  /** M3 daily summary with something to do: My Tasks (12A.15); KD-91: only to approve → those. */
  | { kind: 'my-tasks'; toApprove?: true }
  | {
      kind: 'number';
      itemId: string;
      personId: string;
      contactName: string | null;
      oldPhoneE164: string | null;
      newPhoneE164: string | null;
    }
  | { kind: 'none' };

export const millisOf = (t: TimestampLike | null | undefined): number | null =>
  t && typeof t.toMillis === 'function' ? t.toMillis() : null;

/** Time of the row (the latest event); a local write not stamped yet counts as now. */
export function itemMs(item: Pick<InboxDoc, 'createdAt'>, nowMs: number): number {
  return millisOf(item.createdAt) ?? nowMs;
}

export const isUnread = (item: Pick<InboxDoc, 'readAt'>) => item.readAt == null;

/** Of rows that are unread or were until now: does the filter show it? */
export function matchesFilter(item: Pick<InboxDoc, 'type'>, filter: InboxFilter): boolean {
  return filter !== 'mentions' || MENTION_INBOX_TYPES.includes(item.type);
}

// ---------- sentences ----------

const BOLD_KEYS = new Set(['actor', 'name', 'task', 'project', 'status']);

/** Splits a template into plain and bold parts, filling placeholders. */
export function segmentsOf(template: string, vars: Record<string, string | number>): Segment[] {
  const out: Segment[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (m.index > last) out.push({ text: template.slice(last, m.index), bold: false });
    const key = m[1] as string;
    out.push({ text: key in vars ? String(vars[key]) : m[0], bold: BOLD_KEYS.has(key) });
    last = m.index + m[0].length;
  }
  if (last < template.length) out.push({ text: template.slice(last), bold: false });
  return out.filter((s) => s.text.length > 0);
}

/** Longest name inside a visible sentence (KD-104); screen readers get the whole name. */
export const NAME_LIMIT = 60;

/** A long name cut between words where it can, with "…". */
export function clipName(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= NAME_LIMIT) return name;
  const cut = chars.slice(0, NAME_LIMIT - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > cut.length * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The sentence with its names cut to `NAME_LIMIT`, so a 500-character title neither fills the
 * screen nor pushes out what happened ("… to Done").
 */
export function clipNames(segments: readonly Segment[]): Segment[] {
  return segments.map((s) => (s.bold ? { ...s, text: clipName(s.text) } : s));
}

export const plainText = (segments: readonly Segment[]) => segments.map((s) => s.text).join('');

export type NameOf = (personId: string) => string;

export type SentenceContext = {
  nameOf: NameOf;
  /** Formats a due time for reminders ("9:00 AM" / "09:00", device 12/24 h). */
  formatTime(ms: number): string;
  /** The row's task does not wait for my approval any more: it says so, and does not ask (KD-104). */
  decided?: boolean;
};

/** "a task" as the title of a row. */
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function roleWord(role: InboxMeta['role']): string {
  return role ? IS.roles[role] : IS.roles.member;
}

/** Kinds that are always about one task. */
const TASK_TYPES: readonly InboxType[] = [
  'assigned',
  'unassigned',
  'unassigned_self',
  'mentioned',
  'replied',
  'commented',
  'status_moved',
  'completed',
  'due_reminder',
  'mirror_frozen',
  'moved_project',
  'nudged',
  'approval_asked',
  'sent_back',
];

/** About one task: its name is the title of the row (KD-104). */
export function isAboutOneTask(type: InboxType, meta: InboxMeta): boolean {
  if (TASK_TYPES.includes(type)) return true;
  if (type === 'nudged_tasks') return (meta.taskCount ?? 1) <= 1;
  if (type === 'person_joined' || type === 'approver_changed') return !!meta.taskTitle;
  return !(type in KIND_ICONS) && !!meta.taskTitle;
}

/**
 * What happened (type + meta + actor), as in 16.3. Kinds about one task do not name it: the row does.
 * Empty for a kind newer than this build that is about a task.
 */
export function eventSegments(
  type: InboxType,
  actorId: string | null,
  meta: InboxMeta,
  ctx: SentenceContext,
): Segment[] {
  const actor = actorId ? ctx.nameOf(actorId) : IS.someone;
  const project = meta.projectName || IS.aProject;
  const S = IS.sentences;
  // M4: assignments, moves and completions made by a rule name the rule, not a person.
  if (meta.ruleName && !actorId) {
    const rule = clipName(meta.ruleName);
    if (type === 'assigned') return segmentsOf(S.assigned_by_rule, { rule });
    if (type === 'completed') return segmentsOf(S.completed_by_rule, { rule });
    if (type === 'status_moved')
      return segmentsOf(S.status_moved_by_rule, { rule, status: meta.statusName || '' });
  }
  switch (type) {
    case 'assigned':
    case 'unassigned':
    case 'unassigned_self':
    case 'mentioned':
    case 'replied':
    case 'commented':
    case 'approval_asked':
    case 'sent_back':
      return segmentsOf(S[type], { actor });
    case 'completed':
      return segmentsOf(meta.approved ? S.approved : S.completed, { actor });
    case 'status_moved':
      return segmentsOf(S.status_moved, { actor, status: meta.statusName || '' });
    case 'added_to_project':
    case 'removed_from_project':
    case 'member_left':
    case 'owner_transferred':
      return segmentsOf(S[type], { actor, project });
    case 'role_changed':
      return segmentsOf(S.role_changed, { actor, project, role: roleWord(meta.role) });
    case 'person_joined': {
      const name = meta.personId ? ctx.nameOf(meta.personId) : actor;
      return meta.taskTitle
        ? segmentsOf(S.person_joined_task, { name })
        : segmentsOf(S.person_joined_project, { name, project });
    }
    case 'due_reminder': {
      if (meta.reminderKind === 'due_at_time' && meta.dueAtMs != null)
        return segmentsOf(S.due_at_time, { time: ctx.formatTime(meta.dueAtMs) });
      if (meta.reminderKind === 'due_tomorrow') return segmentsOf(S.due_tomorrow, {});
      return segmentsOf(S.due_today, {});
    }
    case 'number_changed': {
      const name =
        meta.contactName || (meta.personId ? ctx.nameOf(meta.personId) : null) || IS.someone;
      return segmentsOf(S.number_changed, { name });
    }
    case 'mirror_frozen':
      return segmentsOf(
        meta.frozenReason === 'no_access' ? S.mirror_frozen_no_access : S.mirror_frozen_deleted,
        {},
      );
    case 'moved_project':
      return segmentsOf(S.moved_project, { actor, project: meta.toProjectName || IS.aProject });
    case 'moved_tasks':
      return segmentsOf(S.moved_tasks, {
        actor,
        n: formatNumber(meta.taskCount ?? 0),
        project: meta.toProjectName || IS.aProject,
      });
    case 'bulk_job_done': {
      // KD-62, KD-63: what you did to several tasks; `projectName` is where they are now.
      const words = {
        move: [S.bulk_moved_one, S.bulk_moved, S.bulk_moved_some],
        copy: [S.bulk_copied_one, S.bulk_copied, S.bulk_copied_some],
        link: [S.bulk_linked_one, S.bulk_linked, S.bulk_linked_some],
      } as const;
      const [one, other, some] = words[meta.jobAction ?? 'move'] ?? words.move;
      const n = meta.taskCount ?? 0;
      const failed = meta.failedCount ?? 0;
      if (failed > 0)
        return segmentsOf(some, {
          n: formatNumber(n),
          m: formatNumber(n + failed),
          project,
        });
      return segmentsOf(plural(n, { one, other }, { project: '{project}' }), {
        n: formatNumber(n),
        project,
      });
    }
    case 'daily_summary':
      return segmentsOf(S.daily_summary, { name: S.yourDay, counts: dailyCounts(meta) });
    case 'rule_paused':
      return segmentsOf(S.rule_paused, {
        rule: meta.ruleName ? clipName(meta.ruleName) : S.aRule,
        project,
        // The label is only the removed thing's name: build the reason from code + label.
        reason:
          (meta.pausedCode
            ? pausedReason({
                code: meta.pausedCode as never,
                label: meta.pausedLabel ?? null,
              })
            : null) ||
          meta.pausedLabel ||
          S.pausedFallback,
      });
    case 'nudged':
      return segmentsOf(meta.toApprove ? S.nudged_approve : S.nudged, { actor });
    case 'nudged_tasks': {
      // KD-49: one row per person, however many tasks.
      if (isAboutOneTask(type, meta)) return eventSegments('nudged', actorId, meta, ctx);
      const n = formatNumber(meta.taskCount ?? 0);
      if (meta.toApprove) return segmentsOf(S.nudged_approve_tasks, { actor, n });
      return meta.taskList && !meta.projectName
        ? segmentsOf(S.nudged_tasks_mixed, { actor, n })
        : segmentsOf(S.nudged_tasks, { actor, project, n });
    }
    case 'status_moved_tasks': {
      // KD-48: one row per person; no Status name when the tasks went to different ones.
      const n = formatNumber(meta.taskCount ?? 0);
      return meta.statusName
        ? segmentsOf(S.status_moved_tasks, { actor, n, status: meta.statusName })
        : segmentsOf(S.status_moved_tasks_mixed, { actor, n });
    }
    // KD-94
    case 'approval_asked_tasks':
      return segmentsOf(S.approval_asked_tasks, { actor, n: formatNumber(meta.taskCount ?? 0) });
    case 'approver_changed': {
      if (meta.taskTitle) return segmentsOf(S.approver_changed_task, {});
      const more = (meta.projectCount ?? 1) - 1;
      if (more > 0)
        return segmentsOf(S.approver_changed_projects, { project, n: formatNumber(more) });
      const vars = {
        project,
        name: meta.personId ? ctx.nameOf(meta.personId) : '',
        n: formatNumber(meta.taskCount ?? 0),
      };
      const template = meta.personId
        ? meta.taskCount
          ? S.approver_changed_owner_tasks
          : S.approver_changed_owner
        : meta.taskCount
          ? S.approver_changed_tasks
          : S.approver_changed;
      return segmentsOf(template, vars);
    }
    case 'completed_tasks':
      return segmentsOf(meta.approved ? S.approved_tasks : S.completed_tasks, {
        actor,
        n: formatNumber(meta.taskCount ?? 0),
      });
    case 'assigned_tasks':
    case 'unassigned_self_tasks':
      return segmentsOf(S[type], { actor, n: formatNumber(meta.taskCount ?? 0) });
    case 'unassigned_tasks':
      return segmentsOf(meta.mixed ? S.unassigned_tasks_mixed : S.unassigned_tasks, {
        actor,
        n: formatNumber(meta.taskCount ?? 0),
      });
    case 'import_assigned':
      return segmentsOf(S.import_assigned, { actor, project, n: meta.written ?? meta.total ?? 0 });
    case 'import_done':
      return meta.skipped
        ? segmentsOf(S.import_done_skipped, {
            project,
            n: meta.written ?? 0,
            skipped: meta.skipped,
          })
        : segmentsOf(S.import_done, { project, n: meta.written ?? 0 });
    case 'import_stopped':
      return segmentsOf(S.import_stopped, {
        project,
        n: meta.written ?? 0,
        m: meta.total ?? 0,
      });
    default:
      // Types newer than this build: the name of the task (the title) or of the project.
      return meta.taskTitle ? [] : segmentsOf('{project}', { project: capitalized(project) });
  }
}

/** "3 due today, 2 overdue, 1 to approve, 5 updates yesterday"; parts at zero are left out (12A.15). */
export function dailyCounts(meta: InboxMeta): string {
  const S = IS.sentences;
  const parts: string[] = [];
  if (meta.dueToday) parts.push(fmt(S.dueToday, { n: meta.dueToday }));
  if (meta.overdue) parts.push(fmt(S.overdue, { n: meta.overdue }));
  if (meta.approvals) parts.push(fmt(S.toApprove, { n: meta.approvals }));
  if (meta.updates) parts.push(fmt(S.updatesYesterday, { n: meta.updates }));
  return parts.join(', ');
}

export const typesOf = (item: InboxDoc) => (item.types?.length ? item.types : [item.type]);

/** The newest event of a doc. */
export function latest(item: InboxDoc): {
  type: InboxType;
  actorId: string | null;
  meta: InboxMeta;
} {
  return {
    type: item.last?.type ?? item.type,
    actorId: item.last?.actorId ?? item.actorIds[0] ?? null,
    meta: { ...item.meta, ...(item.last?.meta ?? {}) },
  };
}

/** What happened last in a doc; comments of several people as one: "Amit and 2 others commented". */
function docSegments(item: InboxDoc, ctx: SentenceContext): Segment[] {
  const { type, actorId, meta } = latest(item);
  const people = item.actorIds;
  if (type === 'commented' && typesOf(item).length === 1 && people.length > 1) {
    const actor = ctx.nameOf(people[0] as string);
    return people.length === 2
      ? segmentsOf(IS.sentences.commented_two, { actor, name: ctx.nameOf(people[1] as string) })
      : segmentsOf(IS.sentences.commented_many, { actor, n: people.length - 1 });
  }
  if (type === 'approval_asked' && ctx.decided)
    return segmentsOf(IS.sentences.approval_asked_over, {
      actor: actorId ? ctx.nameOf(actorId) : IS.someone,
    });
  return eventSegments(type, actorId, meta, ctx);
}

/** The comment's first lines in quotes. Not under something else that happened after it. */
function docExcerpt(item: InboxDoc): string | null {
  if (!item.excerpt) return null;
  // M3 daily summary: "Overdue: Pay rent" / "Today: Buy router and 1 more" (no quotes).
  if (item.type === 'daily_summary') return item.excerpt;
  if (typesOf(item).length > 1 && latest(item).type !== 'commented') return null;
  const text = commentExcerptText(item.excerpt);
  return text ? `“${text}”` : null;
}

/** One thing that happened, and the comment that came with it. */
export type Happening = { segments: Segment[]; excerpt: string | null };

export type RowText = {
  /** The task's name, or for other rows the sentence. */
  title: Segment[];
  /** The title is a task's name, which may be cut. */
  task: boolean;
  /** About one task: the newest `SHOWN` things that happened. */
  lines: Happening[];
  /** How many more there are. */
  more: number;
  /** Under a title that is a sentence (the daily summary). */
  excerpt: string | null;
};

/** How many things about one task a row shows before "and 2 more". */
const SHOWN = 2;

/**
 * What a row says (RFC KD-104 3.3): the task is the title and the lines say what happened; the same
 * thing by the same person again counts ("nudged you · 3 times"). Only the newest comment is quoted.
 * A row that is not about one task has its sentence as the title.
 */
export function rowText(row: InboxEntry, ctx: SentenceContext): RowText {
  const newest = latest(row);
  if (!isAboutOneTask(newest.type, newest.meta))
    return {
      title: docSegments(row, ctx),
      task: false,
      lines: [],
      more: 0,
      excerpt: docExcerpt(row),
    };
  const found = new Map<string, Happening & { times: number; events: number; reason: boolean }>();
  let more = 0;
  for (const item of row.parts) {
    const segments = docSegments(item, ctx);
    if (segments.length === 0) continue;
    const { type, actorId } = latest(item);
    const mixed = typesOf(item).length > 1;
    // The server keeps only the newest event of a mixed doc.
    if (mixed) more += item.count - 1;
    const events = mixed ? 1 : item.count;
    const several = !mixed && type === 'commented' && item.actorIds.length > 1;
    const times = !mixed && type === 'commented' && !several ? events : 1;
    const key = several ? item.id : `${type}|${actorId}|${plainText(segments)}`;
    const same = found.get(key);
    const reason = item.id === row.reason;
    if (same) {
      same.reason ||= reason;
      same.times += times;
      same.events += events;
    } else found.set(key, { segments, excerpt: docExcerpt(item), times, events, reason });
  }
  const all = [...found.values()];
  const shown = all.slice(0, SHOWN);
  // Newer news never hides why the row is in "For you": it takes the last line.
  const why = all.findIndex((h) => h.reason);
  if (why >= SHOWN) shown.splice(SHOWN - 1, 1, ...all.splice(why, 1));
  const rest = all.filter((h) => !shown.includes(h));
  const quoted = shown.findIndex((h) => h.excerpt);
  return {
    title: [{ text: newest.meta.taskTitle || capitalized(IS.aTask), bold: true }],
    task: true,
    lines: shown.map(({ segments, excerpt, times }, i) => ({
      segments:
        times > 1
          ? [
              ...segments,
              { text: ` · ${fmt(IS.row.times, { n: formatNumber(times) })}`, bold: false },
            ]
          : segments,
      excerpt: i === quoted ? excerpt : null,
    })),
    more: rest.reduce((sum, h) => sum + h.events, more),
    excerpt: null,
  };
}

/** "and 2 more", or null. */
export const moreText = (more: number) =>
  more > 0 ? fmt(IS.row.more, { n: formatNumber(more) }) : null;

/**
 * KD-29: the server strips markdown from new excerpts; rows written before that may still carry
 * `**` or a leading `## `, so the row strips again (one line, as stored).
 */
function commentExcerptText(excerpt: string): string {
  return stripMarkdown(excerpt).replace(/\s+/g, ' ').trim();
}

/** What kind of thing happened (KD-104, RFC 3.4): a small icon on the avatar, or the tile. */
export type KindIcon =
  | 'approval'
  | 'bell'
  | 'mention'
  | 'reply'
  | 'assigned'
  | 'person'
  | 'undo'
  | 'rule'
  | 'file'
  | 'phone'
  | 'comment'
  | 'move'
  | 'check'
  | 'folder'
  | 'linked'
  | 'sun';

const KIND_ICONS: Readonly<Record<InboxType, KindIcon>> = {
  approval_asked: 'approval',
  approval_asked_tasks: 'approval',
  approver_changed: 'approval',
  nudged: 'bell',
  nudged_tasks: 'bell',
  mentioned: 'mention',
  replied: 'reply',
  assigned: 'assigned',
  assigned_tasks: 'assigned',
  import_assigned: 'assigned',
  sent_back: 'undo',
  rule_paused: 'rule',
  import_stopped: 'file',
  import_done: 'file',
  number_changed: 'phone',
  due_reminder: 'bell',
  commented: 'comment',
  status_moved: 'move',
  status_moved_tasks: 'move',
  completed: 'check',
  completed_tasks: 'check',
  bulk_job_done: 'check',
  unassigned: 'person',
  unassigned_tasks: 'person',
  unassigned_self: 'person',
  unassigned_self_tasks: 'person',
  moved_project: 'folder',
  moved_tasks: 'folder',
  mirror_frozen: 'linked',
  added_to_project: 'person',
  role_changed: 'person',
  removed_from_project: 'person',
  member_left: 'person',
  owner_transferred: 'person',
  person_joined: 'person',
  daily_summary: 'sun',
};

/** Rows from the app itself: an icon tile, also where the row names a person. */
const APP_TYPES: readonly InboxType[] = [
  'daily_summary',
  'due_reminder',
  'number_changed',
  'rule_paused',
  'import_done',
  'import_stopped',
  'bulk_job_done',
];

/**
 * The picture of a row: the latest person with the icon of what they did, or an icon tile
 * (`actorId` null) when no person did it (a rule, an import, the app, a kind newer than this build).
 */
export function rowPicture(item: Pick<InboxDoc, 'type' | 'actorIds' | 'meta' | 'last'>): {
  actorId: string | null;
  icon: KindIcon;
} {
  const type = item.last?.type ?? item.type;
  const icon = KIND_ICONS[type] as KindIcon | undefined;
  if (!icon) return { actorId: null, icon: 'bell' };
  if (APP_TYPES.includes(type)) return { actorId: null, icon };
  const actorId =
    (type === 'person_joined' ? item.meta.personId : null) ??
    item.last?.actorId ??
    item.actorIds[0] ??
    null;
  if (!actorId && item.meta.ruleName) return { actorId, icon: 'rule' };
  return { actorId, icon };
}

/** Daily summaries older than the newest one: one grey line each (KD-104). `items`: newest first. */
export function olderSummaryIds(items: readonly Pick<InboxDoc, 'id' | 'type'>[]): Set<string> {
  const ids = items.filter((i) => i.type === 'daily_summary').map((i) => i.id);
  return new Set(ids.slice(1));
}

// ---------- targets ----------

export function targetOf(
  item: Pick<InboxDoc, 'id' | 'type' | 'projectId' | 'taskId' | 'commentId' | 'meta'>,
): InboxTarget {
  // M3 daily summary: My Tasks when there is anything to do or approve, else stay in the Inbox.
  if (item.type === 'daily_summary') {
    if (item.meta?.dueToday || item.meta?.overdue) return { kind: 'my-tasks' };
    return item.meta?.approvals ? { kind: 'my-tasks', toApprove: true } : { kind: 'none' };
  }
  if (item.type === 'number_changed') {
    if (!item.meta.personId) return { kind: 'none' };
    return {
      kind: 'number',
      itemId: item.id,
      personId: item.meta.personId,
      contactName: item.meta.contactName ?? null,
      oldPhoneE164: item.meta.oldPhoneE164 ?? null,
      newPhoneE164: item.meta.newPhoneE164 ?? null,
    };
  }
  if (item.type === 'rule_paused' && item.projectId && item.meta?.ruleId)
    return { kind: 'rule', projectId: item.projectId, ruleId: item.meta.ruleId };
  // KD-62: the tasks that could not be moved, else the project the others are in now.
  if (item.type === 'bulk_job_done' && item.meta?.failedCount && item.id)
    return { kind: 'task-list', itemId: item.id };
  // KD-61: selected tasks → the list of those.
  if (item.type === 'nudged_tasks' && !item.taskId && item.meta?.taskList && item.id)
    return { kind: 'task-list', itemId: item.id };
  // KD-49 "Nudge everyone": several tasks → your tasks in the project (J3 filtered to you), or My
  // Tasks when you are only assigned there (J3 is for members); one task → that task (below).
  if (item.type === 'nudged_tasks' && !item.taskId && item.projectId)
    return item.meta?.taskOnly
      ? { kind: 'my-tasks' }
      : { kind: 'project-mine', projectId: item.projectId };
  if (TASK_LIST_INBOX_TYPES.includes(item.type) && item.id)
    return { kind: 'task-list', itemId: item.id };
  if (item.type === 'import_stopped' && item.meta?.importId)
    return { kind: 'import', importId: item.meta.importId };
  if (item.taskId && item.projectId && item.type !== 'removed_from_project')
    return {
      kind: 'task',
      projectId: item.projectId,
      taskId: item.taskId,
      commentId: item.commentId ?? null,
    };
  if (item.projectId) return { kind: 'project', projectId: item.projectId };
  return { kind: 'none' };
}

// ---------- days and times ----------

function startOfDayMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days from `ms` to `nowMs` (0 = today, 1 = yesterday). */
export function daysAgo(ms: number, nowMs: number): number {
  return Math.round((startOfDayMs(nowMs) - startOfDayMs(ms)) / 86_400_000);
}

/** Local `YYYY-MM-DD` (section key, testID `inbox.section-{dayKey}`). */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Section title: "Today", "Yesterday", "Mon 1 Dec" (year when not this year). */
export function dayTitle(ms: number, nowMs: number): string {
  const ago = daysAgo(ms, nowMs);
  if (ago === 0) return IS.day.today;
  if (ago === 1) return IS.day.yesterday;
  return formatDayMonth(ms, nowMs);
}

/** Meta-line time: "Now", "2m", "3h", "Yesterday", "Mon", "3 Dec" (year when not this year). */
export function relativeTime(ms: number, nowMs: number): string {
  const ago = daysAgo(ms, nowMs);
  if (ago <= 0) {
    const minutes = Math.max(0, Math.floor((nowMs - ms) / 60_000));
    if (minutes < 1) return IS.time.now;
    if (minutes < 60) return fmt(IS.time.minutes, { n: formatNumber(minutes) });
    return fmt(IS.time.hours, { n: formatNumber(Math.floor(minutes / 60)) });
  }
  if (ago === 1) return IS.time.yesterday;
  if (ago < 7) return formatWeekday(ms);
  return formatDayMonth(ms, nowMs, { weekday: false });
}

/** Spoken time for the row label: "2 minutes ago", "Yesterday", "Monday", "3 Dec". */
export function spokenTime(ms: number, nowMs: number): string {
  const ago = daysAgo(ms, nowMs);
  if (ago <= 0) {
    const minutes = Math.max(0, Math.floor((nowMs - ms) / 60_000));
    if (minutes < 1) return IS.time.spokenNow;
    if (minutes < 60)
      return plural(minutes, { one: IS.time.spokenMinute, other: IS.time.spokenMinutes });
    const hours = Math.floor(minutes / 60);
    return plural(hours, { one: IS.time.spokenHour, other: IS.time.spokenHours });
  }
  if (ago === 1) return IS.time.yesterday;
  if (ago < 7) return formatWeekday(ms, 'long');
  return relativeTime(ms, nowMs);
}

export type InboxSection<T> = { key: string; title: string; data: T[] };

/** Groups rows (newest first) into day sections, keeping order. */
export function daySections<T extends Pick<InboxDoc, 'createdAt'>>(
  items: readonly T[],
  nowMs: number,
): InboxSection<T>[] {
  const out: InboxSection<T>[] = [];
  for (const item of items) {
    const ms = itemMs(item, nowMs);
    const key = dayKey(ms);
    const current = out[out.length - 1];
    if (current && current.key === key) current.data.push(item);
    else out.push({ key, title: dayTitle(ms, nowMs), data: [item] });
  }
  return out;
}

/**
 * Docs (newest first) as rows: one per task, at the place of its newest doc (KD-104). Unread while
 * any of it is. It opens at the newest comment, as docs merged by the server do.
 */
export function mergeByTask(items: readonly InboxDoc[]): InboxEntry[] {
  const byTask = new Map<string, InboxDoc[]>();
  for (const item of items) {
    const { type, meta } = latest(item);
    const key = item.taskId && isAboutOneTask(type, meta) ? `task:${item.taskId}` : item.id;
    const parts = byTask.get(key);
    if (parts) parts.push(item);
    else byTask.set(key, [item]);
  }
  return [...byTask.values()].map((parts) => {
    const newest = parts[0] as InboxDoc;
    return {
      ...newest,
      readAt: parts.some(isUnread) ? null : newest.readAt,
      commentId:
        parts.find((p) => p.commentId && p.projectId === newest.projectId)?.commentId ?? null,
      parts,
    };
  });
}

/** The list: day sections with one row per task in each. */
export function inboxSections(
  items: readonly InboxDoc[],
  nowMs: number,
): InboxSection<InboxEntry>[] {
  return daySections(items, nowMs).map((s) => ({ ...s, data: mergeByTask(s.data) }));
}

/**
 * Screen-reader label (12.3): "Unread. Buy router. Karan assigned you. Home setup. 2 minutes ago."
 */
export function rowLabel(args: {
  unread: boolean;
  text: RowText;
  projectName: string | null;
  spoken: string;
}): string {
  return [
    args.unread ? IS.unread : null,
    plainText(args.text.title),
    args.text.excerpt,
    ...args.text.lines.flatMap((l) => [plainText(l.segments), l.excerpt]),
    moreText(args.text.more),
    args.projectName,
    args.spoken.charAt(0).toUpperCase() + args.spoken.slice(1),
  ]
    .filter((p): p is string => !!p)
    .map((p) => (/[.!?…”"]$/.test(p) ? p : `${p}.`))
    .join(' ');
}

/** Ids of unread rows ("Mark all as read"). */
export function unreadIds(items: readonly Pick<InboxDoc, 'id' | 'readAt'>[]): string[] {
  return items.filter(isUnread).map((i) => i.id);
}
