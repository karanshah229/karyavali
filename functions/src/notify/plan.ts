/**
 * Pure M2b notification decisions (no Firebase imports, unit-tested):
 * who is told about a task or comment event, the strongest reason per person
 * (ux-spec 16.3 dedup), Inbox row merging, and push texts.
 */
import {
  INBOX_MAX_ACTORS,
  NOTIFY_STRENGTH,
  type InboxMeta,
  type InboxType,
  type ReminderKind,
  type Role,
} from '@karyavali/shared';
import { valuesEqual } from '../lib/equality';
import type { DocData } from '../audit/diff';
import type { CommentNotificationPlan } from '../collab/plan';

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
  // M3: a task arriving through Move to project, or made by a repeat, notifies no one
  // (12A.7; "the next one is created" is silent, including its assignees).
  if (!before && (isSet(after.movedFrom) || after.serverOrigin === 'recurrence')) return [];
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

  if (taskWriteMovesStatus(before, after)) {
    const from = ctx.columnOf(before?.columnId);
    const to = ctx.columnOf(after.columnId);
    if (!from.deleted) {
      const toDone = (to.category ?? after.statusCategory) === 'done';
      const fromDone = (from.category ?? before?.statusCategory) === 'done';
      const type: InboxType = toDone && !fromDone ? 'completed' : 'status_moved';
      const meta = { ...ctx.meta, statusName: to.name };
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
  return strongestPerRecipient(
    out.filter(
      (e) => e.recipientId !== ctx.actorId && canSeeTask(e.recipientId, ctx.task, ctx.memberIds),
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
}

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', member: 'Member', viewer: 'Viewer' };

/** Push title and body per ux-spec 16.3; null for types that are never pushed. */
export function pushText(i: PushTextInput): { title: string; body: string } | null {
  const task = i.taskTitle ?? 'a task';
  const project = i.projectName ?? '';
  const quoted = i.excerpt ? `"${i.excerpt}"` : '';
  if (i.ruleName) {
    const via = [`Rule "${i.ruleName}"`, project].filter(Boolean).join(' · ');
    if (i.type === 'assigned')
      return {
        title: 'A rule assigned you a task',
        body: [task, project, i.dueText ? `Due ${i.dueText}` : null].filter(Boolean).join(' · '),
      };
    if (i.type === 'status_moved')
      return { title: `${task} moved to ${i.statusName ?? 'another status'}`, body: via };
    if (i.type === 'completed') return { title: `${task} was completed`, body: via };
  }
  switch (i.type) {
    case 'assigned':
      return {
        title: `${i.actorName} assigned you a task`,
        body: [task, project, i.dueText ? `Due ${i.dueText}` : null].filter(Boolean).join(' · '),
      };
    case 'mentioned':
      return { title: `${i.actorName} mentioned you`, body: quoted ? `${task}: ${quoted}` : task };
    case 'replied':
      return { title: `${i.actorName} replied to you`, body: quoted ? `${task}: ${quoted}` : task };
    case 'commented':
      return { title: `${i.actorName} commented on ${task}`, body: quoted || project };
    case 'status_moved':
      return {
        title: `${i.actorName} moved ${task} to ${i.statusName ?? 'another status'}`,
        body: project,
      };
    case 'completed':
      return { title: `${i.actorName} completed ${task}`, body: project };
    case 'added_to_project': {
      const role = i.role ? `You're a ${ROLE_LABEL[i.role]}.` : '';
      const n =
        typeof i.openTaskCount === 'number'
          ? `${i.openTaskCount} open task${i.openTaskCount === 1 ? '' : 's'}.`
          : '';
      return {
        title: `${i.actorName} added you to ${project}`,
        body: [role, n].filter(Boolean).join(' '),
      };
    }
    case 'owner_transferred':
      return {
        title: `${i.actorName} made you the owner of ${project}`,
        body: 'You now manage its members and settings.',
      };
    case 'person_joined':
      return {
        title: `${i.actorName} joined Karyavali`,
        body: i.taskTitle ? `They can now see ${i.taskTitle}.` : `They joined ${project}.`,
      };
    case 'due_reminder': {
      const title =
        i.reminderKind === 'due_tomorrow'
          ? `${task} is due tomorrow`
          : i.reminderKind === 'due_at_time' && i.reminderTime
            ? `${task} is due at ${i.reminderTime}`
            : `${task} is due today`;
      return { title, body: project };
    }
    default:
      return null;
  }
}

/** "Due 5 Dec" style date for the assignment push body, in the recipient's zone. */
export function formatDueText(dueMs: number, hasTime: boolean, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone };
  if (hasTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  try {
    return new Intl.DateTimeFormat('en-IN', opts).format(new Date(dueMs));
  } catch {
    return new Intl.DateTimeFormat('en-IN', { ...opts, timeZone: 'UTC' }).format(new Date(dueMs));
  }
}

/** "9:00 AM" in the recipient's zone (reminder "due at {time}"). */
export function formatTime(ms: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    }).format(new Date(ms));
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(ms));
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
    }
  >();
  for (const it of items) {
    const type = it.type;
    if (type !== 'assigned' && type !== 'added_to_project') continue;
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
      };
      if (type === 'added_to_project' && projectId) {
        if (cur.projects.size === 0) {
          cur.projectId = projectId;
          cur.taskId = null;
          cur.meta = { projectName: meta.projectName ?? null };
        }
        cur.projects.add(projectId);
      } else if (taskId) {
        if (cur.projects.size === 0 && cur.tasks.size === 0) {
          cur.projectId = projectId;
          cur.taskId = taskId;
          cur.meta = {
            taskTitle: meta.taskTitle ?? null,
            shortId: meta.shortId ?? null,
            projectName: meta.projectName ?? null,
          };
        }
        cur.tasks.add(taskId);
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
    meta: { ...v.meta, personId, taskCount: v.tasks.size, projectCount: v.projects.size },
  }));
}
