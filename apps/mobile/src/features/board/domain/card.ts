import {
  isBlocked,
  shortTaskId,
  type Column,
  type ProjectForApprover,
  type Tag,
} from '@karyavali/shared';

import { formatDueDate, isDueToday, isOverdue, taskDueMs } from '@/data/dates';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { waitingWords } from '@/features/tasks/domain/approver';
import {
  repeatIconLabel,
  repeatOf,
  repeatsLine,
  repeatSummary,
} from '@/features/tasks/domain/repeat';
import { fmt } from '@/i18n';

import { BS } from '../strings';
import { allowedColumnIds, linkedInfo, linkedLabel, type LinkedInfo } from './linked';

export type CardTag = { id: string; name: string; color: string };

/** An assignee as a card shows it (facepile; names for the screen-reader label). */
export type CardPerson = {
  personId: string;
  name: string;
  avatarUrl: string | null;
  dormant: boolean;
};

/** Everything a card (9.1) or row (9.2) shows, computed once outside the item component. */
export type CardInfo = {
  id: string;
  projectId: string;
  title: string;
  shortId: string | null;
  pending: boolean;
  failed: boolean;
  pinned: boolean;
  priority: TaskDoc['priority'];
  /** `repeats`: M3 spoken label of the repeat icon ("Repeats weekly"), null when it doesn't repeat. */
  due: { label: string; overdue: boolean; today: boolean; repeats?: string | null } | null;
  /** KD-86: "Every day", with the repeat icon, where a repeating task has no due date. */
  repeat?: string | null;
  subtasks: { done: number; total: number } | null;
  checklist: { done: number; total: number } | null;
  tags: CardTag[];
  moreTags: number;
  statusName: string;
  category: TaskDoc['statusCategory'];
  /** M2: Blocked badge (open blockers, not in a Done status). */
  blocked: boolean;
  /** KD-94: finished, and what it waits for (`waitingWords`). */
  waiting?: string | null;
  /** M2: assignees, for the facepile. */
  assignees: CardPerson[];
  /** M2: Everyone completes with 2+ assignees: ring "1/3". */
  progress: { done: number; total: number } | null;
  /** M2b: cover image (attachment id) shown at the top of the card (12.4.5). */
  coverAttachmentId: string | null;
  /** Composed screen-reader label (ux-spec §9.1). */
  label: string;
  /** M3 Linked task (12A.6): layers meta instead of ID, priority, tags and people. */
  linked?: LinkedInfo | null;
  /** M3: statuses it may be moved to (Linked tasks: the original's type); null = any. */
  allowedColumnIds?: string[] | null;
};

export type CardContext = {
  /** KD-94: whose approval its tasks need. */
  approval?: ProjectForApprover;
  projectKey: string;
  columns: readonly Column[];
  tags: Record<string, Tag>;
  /** Live child tasks per parent id (for "1 of 3 subtasks done"). */
  children: ReadonlyMap<string, readonly TaskDoc[]>;
  pinned: ReadonlySet<string>;
  failed: ReadonlySet<string>;
  nowMs: number;
  /** M2: names and avatars of assignees (L2). Without it the facepile is empty. */
  person?: (personId: string) => Omit<CardPerson, 'personId'>;
};

const MAX_TAGS = 2;

/** "Amit", "Amit and Rajesh", "Amit, Rajesh and Priya". */
function spoken(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Index child tasks by parent id. */
export function childrenByParent(tasks: readonly TaskDoc[]): Map<string, TaskDoc[]> {
  const map = new Map<string, TaskDoc[]>();
  for (const t of tasks) {
    if (!t.parentId) continue;
    const list = map.get(t.parentId) ?? [];
    list.push(t);
    map.set(t.parentId, list);
  }
  return map;
}

export function cardInfo(task: TaskDoc, ctx: CardContext): CardInfo {
  const column = ctx.columns.find((c) => c.id === task.columnId);
  const statusName = column?.name ?? BS.status[task.statusCategory];
  if (task.kind === 'mirror') return linkedCardInfo(task, ctx, statusName);
  const shortId = shortTaskId(ctx.projectKey, task.number);
  const dueMs = taskDueMs(task);
  const repeating = task.statusCategory === 'done' ? null : repeatOf(task);
  const due =
    dueMs == null
      ? null
      : {
          label: formatDueDate(dueMs, ctx.nowMs),
          overdue: task.statusCategory !== 'done' && isOverdue(dueMs, task.dueHasTime, ctx.nowMs),
          today: isDueToday(dueMs, ctx.nowMs),
          repeats: repeating ? repeatIconLabel(repeating) : null,
        };
  // M2: the server keeps subtaskCount / subtaskDoneCount on the parent; fall back to children.
  const kids = ctx.children.get(task.id) ?? [];
  const subtasks =
    task.subtaskCount != null
      ? task.subtaskCount > 0
        ? { done: task.subtaskDoneCount ?? 0, total: task.subtaskCount }
        : null
      : kids.length > 0
        ? { done: kids.filter((k) => k.statusCategory === 'done').length, total: kids.length }
        : null;
  const blocked = isBlocked(task);
  const waiting = waitingWords(task, ctx.approval);
  const assigneeIds = [...new Set(task.assigneeIds ?? [])];
  const assignees: CardPerson[] = ctx.person
    ? assigneeIds.map((id) => ({ personId: id, ...ctx.person!(id) }))
    : [];
  const doneBy = task.completion?.doneBy ?? {};
  const progress =
    task.completion?.mode === 'all' && assigneeIds.length >= 2
      ? { done: assigneeIds.filter((id) => id in doneBy).length, total: assigneeIds.length }
      : null;
  const items = task.checklist ?? [];
  const checklist =
    items.length > 0 ? { done: items.filter((i) => i.done).length, total: items.length } : null;
  const allTags = task.tagIds
    .map((id) => (ctx.tags[id] ? { id, name: ctx.tags[id].name, color: ctx.tags[id].color } : null))
    .filter((t): t is CardTag => t !== null);
  const pinned = ctx.pinned.has(`${task.projectId}/${task.id}`);
  const failed = ctx.failed.has(task.id);

  const parts = [
    task.title,
    pinned ? BS.card.pinned : null,
    shortId ?? BS.card.pendingLabel,
    statusName,
    due
      ? `${fmt(BS.card.due, { date: due.label })}${due.overdue ? `, ${BS.card.overdue}` : ''}`
      : null,
    due ? due.repeats : repeating ? repeatsLine(repeating) : null,
    task.priority ? fmt(BS.card.priority, { priority: BS.priority[task.priority] }) : null,
    waiting,
    blocked ? BS.card.blocked : null,
    subtasks ? fmt(BS.card.subtasks, { n: subtasks.done, m: subtasks.total }) : null,
    checklist ? fmt(BS.card.checklist, { n: checklist.done, m: checklist.total }) : null,
    allTags.length > 0 ? fmt(BS.card.tags, { list: allTags.map((t) => t.name).join(', ') }) : null,
    assignees.length > 0
      ? fmt(BS.card.assignedTo, { names: spoken(assignees.map((a) => a.name)) })
      : null,
    progress ? fmt(BS.card.progress, { n: progress.done, m: progress.total }) : null,
    failed ? BS.card.notSaved : null,
  ];

  return {
    id: task.id,
    projectId: task.projectId,
    coverAttachmentId: task.coverAttachmentId ?? null,
    title: task.title,
    shortId,
    pending: !shortId,
    failed,
    pinned,
    priority: task.priority ?? null,
    due,
    repeat: !due && repeating ? repeatSummary(repeating) : null,
    subtasks,
    checklist,
    tags: allTags.slice(0, MAX_TAGS),
    moreTags: Math.max(0, allTags.length - MAX_TAGS),
    statusName,
    category: task.statusCategory,
    blocked,
    waiting,
    assignees,
    progress,
    label: parts.filter(Boolean).join('. '),
  };
}

/** Card info of a Linked task (12A.6): title, layers meta, due date; nothing else is shared. */
function linkedCardInfo(task: TaskDoc, ctx: CardContext, statusName: string): CardInfo {
  const dueMs = taskDueMs(task);
  const hasTime = task.snapshot?.dueHasTime === true;
  const pinned = ctx.pinned.has(`${task.projectId}/${task.id}`);
  const failed = ctx.failed.has(task.id);
  const due =
    dueMs == null
      ? null
      : {
          label: formatDueDate(dueMs, ctx.nowMs),
          overdue: task.statusCategory !== 'done' && isOverdue(dueMs, hasTime, ctx.nowMs),
          today: isDueToday(dueMs, ctx.nowMs),
        };
  const linked = linkedInfo(task);
  return {
    id: task.id,
    projectId: task.projectId,
    coverAttachmentId: null,
    title: task.title,
    shortId: null,
    pending: task.pending,
    failed,
    pinned,
    priority: null,
    due,
    subtasks: null,
    checklist: null,
    tags: [],
    moreTags: 0,
    statusName,
    category: task.statusCategory,
    blocked: false,
    assignees: [],
    progress: null,
    linked,
    allowedColumnIds: allowedColumnIds(ctx.columns, task),
    label: linkedLabel(task, statusName, ctx.nowMs, [
      pinned ? BS.card.pinned : null,
      failed ? BS.card.notSaved : null,
    ]),
  };
}

/**
 * Changing a task from a card or row (12.1, F3 variant): editors, or the people assigned to it or
 * to a task above it (a Viewer included, KD-77). Never in an archived project.
 */
export function canWorkOn(
  task: Pick<TaskDoc, 'assigneeIds'> & Partial<Pick<TaskDoc, 'kind' | 'inheritedIds'>>,
  project: Pick<ProjectDoc, 'archived'> | null,
  canEdit: boolean,
  viewerId: string | null,
): boolean {
  if (canEdit) return true;
  // Linked tasks can't be assigned: only Owner and Members place them (12A.1).
  if (task.kind === 'mirror') return false;
  return (
    !!project &&
    !project.archived &&
    !!viewerId &&
    (task.assigneeIds.includes(viewerId) || (task.inheritedIds ?? []).includes(viewerId))
  );
}

/**
 * Line under the card menu title (F3 variants, 12.1): an archived project says so; a Viewer on a
 * card they can't work on reads "You can view this project but not change it."; otherwise none.
 */
export function menuNote(
  project: Pick<ProjectDoc, 'archived'> | null,
  canEdit: boolean,
  canWorkOnTask: boolean,
): string | undefined {
  if (canEdit || !project) return undefined;
  if (project.archived) return BS.archivedNote;
  return canWorkOnTask ? undefined : BS.viewerMenuNote;
}

/**
 * J3 footnote for a Viewer (ux-spec §11 Viewer row, 12.1): "You can view this project.". None for
 * other roles, and none in an archived project (its own note already says it is read-only).
 */
export function projectFootnote(
  project: Pick<ProjectDoc, 'archived'> | null,
  role: string | null,
): string | null {
  if (!project || project.archived || role !== 'viewer') return null;
  return BS.viewerNote;
}
