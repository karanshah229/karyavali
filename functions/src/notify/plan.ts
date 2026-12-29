/**
 * Pure M2b notification decisions (no Firebase imports, unit-tested):
 * who is told about a task or comment event, the strongest reason per person
 * (ux-spec 16.3 dedup), Inbox row merging, and push texts.
 */
import {
  commentPreviewText,
  decidingApprover,
  DEFAULT_LOCALE,
  excerptOf,
  fillTemplate,
  INBOX_MAX_ACTORS,
  LOCALE_INTL_TAG,
  pluralText,
  type Locale,
  NOTIFY_STRENGTH,
  type InboxMeta,
  type InboxType,
  type ProjectForApprover,
  type ReminderKind,
  type Role,
} from '@karyavali/shared';
import {
  APPROVER_REMOVED,
  completionOf,
  taskForApprover,
  waitsForApproval,
} from '../approval/plan';
import { valuesEqual } from '../lib/equality';
import { sentBackNow, type DocData } from '../audit/diff';
import type { CommentNotificationPlan } from '../collab/plan';
import { PUSH_TEXT } from './text';

/** One Inbox item (and maybe a push) for one person. */
export interface NotifyEvent {
  type: InboxType;
  recipientId: string;
  actorId: string | null;
  projectId: string | null;
  taskId: string | null;
  commentId?: string | null;
  excerpt?: string | null;
  meta: InboxMeta;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
}
const isSet = (v: unknown): boolean => v !== undefined && v !== null;

function noteSet(b: DocData | null, a: DocData, code: string): boolean {
  const note = a.serverNote as { code?: unknown } | null | undefined;
  return note?.code === code && !valuesEqual(b?.serverNote ?? null, a.serverNote ?? null);
}

/** Keep one event per recipient: the strongest reason (mention > reply > assignment > comment > status). */
export function strongestPerRecipient(events: readonly NotifyEvent[]): NotifyEvent[] {
  const best = new Map<string, NotifyEvent>();
  for (const e of events) {
    const cur = best.get(e.recipientId);
    if (!cur || (NOTIFY_STRENGTH[e.type] ?? 0) > (NOTIFY_STRENGTH[cur.type] ?? 0))
      best.set(e.recipientId, e);
  }
  return [...best.values()];
}

/** People who can see a task: project members, assignees and responsible people. */
export function canSeeTask(personId: string, task: DocData, memberIds: readonly string[]): boolean {
  return (
    memberIds.includes(personId) ||
    strings(task.assigneeIds).includes(personId) ||
    strings(task.responsibleIds).includes(personId)
  );
}

/** The decision #7 set for status events: assignees, creator, people who have commented. */
export function decisionSevenSet(task: DocData, commenterIds: readonly string[]): string[] {
  const creator = typeof task.creatorId === 'string' ? [task.creatorId] : [];
  return [...new Set([...strings(task.assigneeIds), ...creator, ...commenterIds])];
}

export interface TaskNotifyContext {
  projectId: string;
  taskId: string;
  actorId: string | null;
  memberIds: readonly string[];
  commenterIds: readonly string[];
  /**
   * M3 (A49): adders of live Linked tasks of this task. They get its status
   * moves and completion when they can still see it and aren't the actor.
   */
  linkedAdderIds?: readonly string[];
  /** KD-94: who approves tasks of this project. */
  approval?: ProjectForApprover;
  /** Status name and type by column id (deleted Statuses included). */
  columnOf: (columnId: unknown) => {
    name: string | null;
    category: string | null;
    deleted: boolean;
  };
  meta: InboxMeta;
}

/** Does this task write need the commenters list (a status move that may notify)? */
export function taskWriteMovesStatus(before: DocData | null, after: DocData | null): boolean {
  return !!before && !!after && !valuesEqual(before.columnId, after.columnId);
}

/**
 * Notifications for a task write (16.3): assigned, unassigned (Inbox only),
 * "unassigned themselves" to the creator, status moved / completed to the #7
 * set. Never the actor; people who can't see the task get nothing (except
 * the person just unassigned, who is told in the Inbox). Nothing for deleted
 * or Linked tasks, number-change moves, moves caused by a deleted Status,
 * and History-only edits.
 */
export function planTaskNotifications(
  before: DocData | null,
  after: DocData | null,
  ctx: TaskNotifyContext,
): NotifyEvent[] {
  if (!after || after.kind === 'mirror' || isSet(after.deletedAt) || after.archived === true)
    return [];
  if (before && isSet(before.deletedAt)) return []; // restore
  if (noteSet(before, after, 'number_changed')) return [];
  // KD-94: put back where it was; the move into Done told nobody either.
  if (noteSet(before, after, 'approval_needed')) return [];
  // KD-36: a person deleting their account is taken off their tasks silently.
  // KD-94: it may wait for its approver because of that.
  if (accountDeletionWrite(before, after)) return approvalEvents(before, after, ctx);
  // KD-94: many tasks done at once because the project has no approver any more.
  if (stampReason(before, after) === APPROVER_REMOVED) return [];
  // M3: a task arriving through Move to project, or made by a repeat, notifies no one
  // (12A.7; "the next one is created" is silent, including its assignees). KD-94: but a finished
  // one may wait for an approver there.
  if (!before && isSet(after.movedFrom)) return approvalEvents(before, after, ctx);
  if (!before && after.serverOrigin === 'recurrence') return [];
  // KD-63: copies made by a server job: it sends one row for all of them.
  if (!before && after.serverOrigin === 'copy_job') return [];
  // M4: imported tasks (one Inbox row per assignee, from the import job) and template
  // starter tasks notify no one.
  if (!before && (after.origin === 'import' || after.origin === 'template')) return [];
  const actor = ctx.actorId;
  const base = { actorId: actor, projectId: ctx.projectId, taskId: ctx.taskId };
  const out: NotifyEvent[] = [];

  const was = strings(before?.assigneeIds);
  const now = strings(after.assigneeIds);
  for (const id of now)
    if (!was.includes(id) && id !== actor)
      out.push({ ...base, type: 'assigned', recipientId: id, meta: ctx.meta });
  if (before && !noteSet(before, after, 'member_removed')) {
    const creator = typeof after.creatorId === 'string' ? after.creatorId : null;
    for (const id of was) {
      if (now.includes(id)) continue;
      if (id === actor) {
        if (creator && creator !== actor)
          out.push({ ...base, type: 'unassigned_self', recipientId: creator, meta: ctx.meta });
      } else out.push({ ...base, type: 'unassigned', recipientId: id, meta: ctx.meta });
    }
  }

  out.push(...approvalEvents(before, after, ctx));
  if (taskWriteMovesStatus(before, after)) {
    const from = ctx.columnOf(before?.columnId);
    const to = ctx.columnOf(after.columnId);
    if (!from.deleted) {
      const toDone = (to.category ?? after.statusCategory) === 'done';
      const fromDone = (from.category ?? before?.statusCategory) === 'done';
      const type: InboxType = toDone && !fromDone ? 'completed' : 'status_moved';
      const approved =
        type === 'completed' && !!before && waitsForApproval(before, ctx.approval ?? {});
      const meta = { ...ctx.meta, statusName: to.name, ...(approved ? { approved } : {}) };
      const set = decisionSevenSet(after, ctx.commenterIds);
      for (const id of set)
        if (id !== actor && canSeeTask(id, after, ctx.memberIds))
          out.push({ ...base, type, recipientId: id, meta });
      for (const id of ctx.linkedAdderIds ?? [])
        if (id !== actor && !set.includes(id) && canSeeTask(id, after, ctx.memberIds))
          out.push({ ...base, type, recipientId: id, meta: { ...meta, viaLinkedTask: true } });
    }
  }
  return strongestPerRecipient(out);
}

/**
 * KD-94: the approver hears that a task waits for them, and those who had finished it that it was
 * sent back. Nobody is told what they did themselves.
 */
function approvalEvents(
  before: DocData | null,
  after: DocData,
  ctx: TaskNotifyContext,
): NotifyEvent[] {
  const { actorId, projectId, taskId, meta } = ctx;
  const project = ctx.approval ?? {};
  const base = { actorId, projectId, taskId, meta };
  const partsOf = (d: DocData | null) => (d ? Object.keys(completionOf(d).doneBy) : []);
  if (before && sentBackNow(before, after)) {
    const { reason } = after.sentBack as { reason?: string | null };
    return partsOf(before)
      .filter((id) => id !== actorId && canSeeTask(id, after, ctx.memberIds))
      .map((recipientId) => ({
        ...base,
        type: 'sent_back',
        recipientId,
        excerpt: reason ? excerptOf(reason) : null,
      }));
  }
  // Reopened: the server clears the parts, so it does not wait.
  if (!waitsForApproval(after, project) || before?.statusCategory === 'done') return [];
  const recipientId = decidingApprover(taskForApprover(after), project);
  if (!recipientId || recipientId === actorId) return [];
  const waited = !!before && waitsForApproval(before, project);
  if (!waited && partsOf(after).some((id) => !partsOf(before).includes(id)))
    return [{ ...base, type: 'approval_asked', recipientId }];
  // It waits because of another change, or for someone else than before.
  if (waited && decidingApprover(taskForApprover(before), project) === recipientId) return [];
  return [{ ...base, type: 'approver_changed', actorId: null, recipientId }];
}

function stampReason(before: DocData | null, after: DocData): unknown {
  const stamp = (d: DocData | null) =>
    d?.serverWrite as { id?: unknown; reason?: unknown } | null | undefined;
  const a = stamp(after);
  return a && a.id !== stamp(before)?.id ? a.reason : null;
}

/** This write is deleteAccount taking the person off the task (its serverWrite stamp is new). */
export function accountDeletionWrite(before: DocData | null, after: DocData): boolean {
  return stampReason(before, after) === 'account_deleted';
}

/** Comment notifications from the M2a plan: mentioned, replied, commented (others). */
export function planCommentEvents(
  plan: CommentNotificationPlan,
  ctx: {
    projectId: string;
    taskId: string;
    commentId: string;
    actorId: string;
    task: DocData;
    memberIds: readonly string[];
    /** null for a comment with only attachments (no text). */
    excerpt: string | null;
    meta: InboxMeta;
  },
): NotifyEvent[] {
  const base = {
    actorId: ctx.actorId,
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    commentId: ctx.commentId,
    excerpt: ctx.excerpt,
    meta: ctx.meta,
  };
  const out: NotifyEvent[] = [];
  for (const id of plan.mentioned) out.push({ ...base, type: 'mentioned', recipientId: id });
  if (plan.repliedTo) out.push({ ...base, type: 'replied', recipientId: plan.repliedTo });
  for (const id of plan.others) out.push({ ...base, type: 'commented', recipientId: id });
  // KD-77: someone who sees the task only because they are assigned above it hears about it when
  // they are mentioned, and about nothing else.
  const inherited = strings(ctx.task.inheritedIds);
  return strongestPerRecipient(
    out.filter(
      (e) =>
        e.recipientId !== ctx.actorId &&
        (canSeeTask(e.recipientId, ctx.task, ctx.memberIds) ||
          (e.type === 'mentioned' && inherited.includes(e.recipientId))),
    ),
  );
}

// ---------------------------------------------------------------- inbox rows

/** Fields of a merged row after adding one more event (the server keeps rows, not items). */
export function mergeRow(
  row: DocData,
  e: Pick<NotifyEvent, 'type' | 'actorId' | 'commentId' | 'excerpt' | 'meta'>,
  eventId: string,
): DocData {
  const types = strings(row.types);
  const actorIds = strings(row.actorIds).filter((id) => id !== e.actorId);
  return {
    type: e.type,
    types: types.includes(e.type) ? types : [...types, e.type],
    count: (typeof row.count === 'number' ? row.count : 1) + 1,
    actorIds: (e.actorId ? [e.actorId, ...actorIds] : actorIds).slice(0, INBOX_MAX_ACTORS),
    commentId: e.commentId ?? row.commentId ?? null,
    excerpt: e.excerpt ?? row.excerpt ?? null,
    meta: { ...(row.meta ?? {}), ...e.meta },
    last: { type: e.type, actorId: e.actorId, meta: e.meta },
    eventIds: [...strings(row.eventIds), eventId].slice(-20),
  };
}

// ---------------------------------------------------------------- push texts

export interface PushTextInput {
  type: InboxType;
  actorName: string;
  /** person_joined: the person who joined (= actor). */
  taskTitle: string | null;
  projectName: string | null;
  statusName?: string | null;
  excerpt?: string | null;
  role?: Role | null;
  openTaskCount?: number | null;
  dueText?: string | null;
  reminderKind?: ReminderKind | null;
  reminderTime?: string | null;
  /** M4: the change was made by this rule (16.3 "M4 Inbox and push sentences"). */
  ruleName?: string | null;
  /** KD-49 nudged_tasks, KD-48 *_tasks: how many tasks the row is about. */
  taskCount?: number | null;
  /** KD-94 completed, completed_tasks: this approved them. */
  approved?: boolean | null;
  /** KD-91 nudged, nudged_tasks: they wait for the recipient's approval. */
  toApprove?: boolean | null;
  /** KD-94 approver_changed: how many projects, when an account names them. */
  projectCount?: number | null;
  /** KD-94 approver_changed: who can't approve, so that the Owner does. */
  personName?: string | null;
  /** Recipient's language (people.locale, resolved); English when absent. */
  locale?: Locale;
}

/**
 * Inbox and push excerpt of a comment body (12.16): markdown stripped (KD-29: no raw `##` or
 * `**` in a notification), mentions as "@Name", whitespace collapsed, cut at EXCERPT_LIMIT.
 */
export function commentExcerpt(
  body: string,
  nameOf: (personId: string) => string | null | undefined,
): string | null {
  return excerptOf(commentPreviewText(body, nameOf)) || null;
}

/** Push title and body per ux-spec 16.3, in the recipient's language; null for types that are never pushed. */
export function pushText(i: PushTextInput): { title: string; body: string } | null {
  const locale = i.locale ?? DEFAULT_LOCALE;
  const t = PUSH_TEXT[locale];
  const f = fillTemplate;
  const task = i.taskTitle ?? t.aTask;
  const project = i.projectName ?? '';
  const status = i.statusName ?? t.anotherStatus;
  const actor = i.actorName;
  const quoted = i.excerpt ? f(t.quote, { excerpt: i.excerpt }) : '';
  const due = i.dueText ? f(t.due, { date: i.dueText }) : null;
  if (i.ruleName) {
    const via = [f(t.ruleVia, { rule: i.ruleName }), project].filter(Boolean).join(' · ');
    if (i.type === 'assigned')
      return { title: t.ruleAssignedTitle, body: [task, project, due].filter(Boolean).join(' · ') };
    if (i.type === 'status_moved')
      return { title: f(t.ruleMovedTitle, { task, status }), body: via };
    if (i.type === 'completed') return { title: f(t.ruleCompletedTitle, { task }), body: via };
  }
  switch (i.type) {
    case 'assigned':
      return {
        title: f(t.assignedTitle, { actor }),
        body: [task, project, due].filter(Boolean).join(' · '),
      };
    case 'mentioned':
      return {
        title: f(t.mentionedTitle, { actor }),
        body: quoted ? f(t.quotedBody, { task, quote: quoted }) : task,
      };
    case 'replied':
      return {
        title: f(t.repliedTitle, { actor }),
        body: quoted ? f(t.quotedBody, { task, quote: quoted }) : task,
      };
    case 'commented':
      return { title: f(t.commentedTitle, { actor, task }), body: quoted || project };
    case 'status_moved':
      return { title: f(t.movedTitle, { actor, task, status }), body: project };
    case 'completed':
      return {
        title: f(i.approved ? t.approvedTitle : t.completedTitle, { actor, task }),
        body: project,
      };
    case 'added_to_project': {
      const role = i.role ? f(t.addedRole, { role: t.roles[i.role] }) : '';
      const n =
        typeof i.openTaskCount === 'number' ? pluralText(locale, i.openTaskCount, t.openTasks) : '';
      return {
        title: f(t.addedTitle, { actor, project }),
        body: [role, n].filter(Boolean).join(' '),
      };
    }
    case 'owner_transferred':
      return { title: f(t.ownerTitle, { actor, project }), body: t.ownerBody };
    case 'person_joined':
      return {
        title: f(t.joinedTitle, { actor }),
        body: i.taskTitle
          ? f(t.joinedTaskBody, { task: i.taskTitle })
          : f(t.joinedProjectBody, { project }),
      };
    case 'nudged':
      return {
        title: f(t.nudgedTitle, { actor }),
        body: [task, i.toApprove ? t.approvalAskedBody : null, project, due]
          .filter(Boolean)
          .join(' · '),
      };
    case 'nudged_tasks':
      // KD-49: one push per person. One task reads like a KD-39 nudge; several, "{n} tasks in {project}".
      return {
        title: f(t.nudgedTitle, { actor }),
        body: (typeof i.taskCount === 'number' && i.taskCount > 1
          ? [
              project
                ? pluralText(locale, i.taskCount, t.nudgedTasksBody, { project })
                : pluralText(locale, i.taskCount, t.nudgedTasksMixedBody),
              i.toApprove ? t.approvalAskedBody : null,
            ]
          : [task, i.toApprove ? t.approvalAskedBody : null, project, due]
        )
          .filter(Boolean)
          .join(' · '),
      };
    case 'status_moved_tasks':
      return {
        title: i.statusName
          ? pluralText(locale, i.taskCount ?? 0, t.movedTasksTitle, { actor, status })
          : pluralText(locale, i.taskCount ?? 0, t.movedTasksMixedTitle, { actor }),
        body: project,
      };
    case 'assigned_tasks':
      return {
        title: pluralText(locale, i.taskCount ?? 0, t.assignedTasksTitle, { actor }),
        body: project,
      };
    case 'completed_tasks':
      return {
        title: pluralText(
          locale,
          i.taskCount ?? 0,
          i.approved ? t.approvedTasksTitle : t.completedTasksTitle,
          { actor },
        ),
        body: project,
      };
    case 'approval_asked':
      return {
        title: f(t.approvalAskedTitle, { actor, task }),
        body: [t.approvalAskedBody, project].filter(Boolean).join(' · '),
      };
    case 'approval_asked_tasks':
      return {
        title: pluralText(locale, i.taskCount ?? 0, t.approvalAskedTasksTitle, { actor }),
        body: [t.approvalAskedBody, project].filter(Boolean).join(' · '),
      };
    case 'approver_changed': {
      if (i.taskTitle) return { title: f(t.approverTaskTitle, { task }), body: project };
      const count = i.taskCount
        ? pluralText(locale, i.taskCount, t.approverTasksBody)
        : t.approverBody;
      const more = (i.projectCount ?? 1) - 1;
      if (more > 0)
        return {
          title: pluralText(locale, more, t.approverProjectsTitle, { project }),
          body: count,
        };
      return {
        title: i.personName
          ? f(t.approverOwnerTitle, { name: i.personName, project })
          : f(t.approverTitle, { project }),
        body: count,
      };
    }
    case 'sent_back':
      return { title: f(t.sentBackTitle, { actor, task }), body: quoted || project };
    case 'due_reminder': {
      const title =
        i.reminderKind === 'due_tomorrow'
          ? f(t.dueTomorrow, { task })
          : i.reminderKind === 'due_at_time' && i.reminderTime
            ? f(t.dueAt, { task, time: i.reminderTime })
            : f(t.dueToday, { task });
      return { title, body: project };
    }
    default:
      return null;
  }
}

/** "Someone" in the recipient's language, when the actor has no public name. */
export function someoneText(locale: Locale = DEFAULT_LOCALE): string {
  return PUSH_TEXT[locale].someone;
}

/** Intl tag for server dates: English keeps the existing en-IN dates and en-US times. */
function intlTag(locale: Locale, kind: 'date' | 'time'): string {
  if (locale === 'en') return kind === 'date' ? 'en-IN' : 'en-US';
  return LOCALE_INTL_TAG[locale];
}

/** "Due 5 Dec" style date for the assignment push body, in the recipient's zone and language. */
export function formatDueText(
  dueMs: number,
  hasTime: boolean,
  timeZone: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone };
  if (hasTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  const tag = intlTag(locale, 'date');
  try {
    return new Intl.DateTimeFormat(tag, opts).format(new Date(dueMs));
  } catch {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone: 'UTC' }).format(new Date(dueMs));
  }
}

/** "9:00 AM" (en) / "9:00" (de) in the recipient's zone (reminder "due at {time}"). */
export function formatTime(ms: number, timeZone: string, locale: Locale = DEFAULT_LOCALE): string {
  const tag = intlTag(locale, 'time');
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  try {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone }).format(new Date(ms));
  } catch {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone: 'UTC' }).format(new Date(ms));
  }
}

/** Person-joined summaries: one per person who assigned or added them while dormant. */
export function planJoinedEvents(personId: string, items: readonly DocData[]): NotifyEvent[] {
  const byActor = new Map<
    string,
    {
      projectId: string | null;
      taskId: string | null;
      meta: InboxMeta;
      tasks: Set<string>;
      projects: Set<string>;
      /** From rows about many tasks (KD-59), which name only one. */
      more: number;
    }
  >();
  for (const it of items) {
    const type = it.type;
    if (type !== 'assigned' && type !== 'assigned_tasks' && type !== 'added_to_project') continue;
    const meta = (it.meta ?? {}) as InboxMeta;
    const projectId = typeof it.projectId === 'string' ? it.projectId : null;
    const taskId = typeof it.taskId === 'string' ? it.taskId : null;
    for (const actor of strings(it.actorIds)) {
      if (actor === personId) continue;
      const cur = byActor.get(actor) ?? {
        projectId: null,
        taskId: null,
        meta: {},
        tasks: new Set<string>(),
        projects: new Set<string>(),
        more: 0,
      };
      if (type === 'added_to_project' && projectId) {
        if (cur.projects.size === 0) {
          cur.projectId = projectId;
          cur.taskId = null;
          cur.meta = { projectName: meta.projectName ?? null };
        }
        cur.projects.add(projectId);
      } else if (taskId || type === 'assigned_tasks') {
        if (cur.projects.size === 0 && cur.tasks.size + cur.more === 0) {
          cur.projectId = projectId;
          cur.taskId = taskId;
          cur.meta = {
            taskTitle: meta.taskTitle ?? null,
            shortId: meta.shortId ?? null,
            projectName: meta.projectName ?? null,
          };
        }
        if (taskId) cur.tasks.add(taskId);
        else cur.more += meta.taskCount ?? 0;
      }
      byActor.set(actor, cur);
    }
  }
  return [...byActor.entries()].map(([actor, v]) => ({
    type: 'person_joined' as const,
    recipientId: actor,
    actorId: personId,
    projectId: v.projectId,
    taskId: v.taskId,
    meta: { ...v.meta, personId, taskCount: v.tasks.size + v.more, projectCount: v.projects.size },
  }));
}
