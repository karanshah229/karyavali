import { isBlocked, shortTaskId, type Column, type Tag } from '@karyavali/shared';

import { formatDueDate, isDueToday, isOverdue } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { BS } from '../strings';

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
  due: { label: string; overdue: boolean; today: boolean } | null;
  subtasks: { done: number; total: number } | null;
  checklist: { done: number; total: number } | null;
  tags: CardTag[];
  moreTags: number;
  statusName: string;
  category: TaskDoc['statusCategory'];
  /** M2: Blocked badge (open blockers, not in a Done status). */
  blocked: boolean;
  /** M2: assignees, for the facepile. */
  assignees: CardPerson[];
  /** M2: Everyone completes with 2+ assignees: ring "1/3". */
  progress: { done: number; total: number } | null;
  /** M2b: cover image (attachment id) shown at the top of the card (12.4.5). */
  coverAttachmentId: string | null;
  /** Composed screen-reader label (ux-spec §9.1). */
  label: string;
};

export type CardContext = {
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
  const shortId = shortTaskId(ctx.projectKey, task.number);
  const dueMs = millis(task.dueAt);
  const due =
    dueMs == null
      ? null
      : {
          label: formatDueDate(dueMs, ctx.nowMs),
          overdue: task.statusCategory !== 'done' && isOverdue(dueMs, task.dueHasTime, ctx.nowMs),
          today: isDueToday(dueMs, ctx.nowMs),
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
    task.priority ? fmt(BS.card.priority, { priority: BS.priority[task.priority] }) : null,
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
    subtasks,
    checklist,
    tags: allTags.slice(0, MAX_TAGS),
    moreTags: Math.max(0, allTags.length - MAX_TAGS),
    statusName,
    category: task.statusCategory,
    blocked,
    assignees,
    progress,
    label: parts.filter(Boolean).join('. '),
  };
}

/**
 * Status and completion on a card or row (12.1, F3 variant): editors, or the task's assignees
 * (an assigned Viewer included). Never in an archived project.
 */
export function canWorkOn(
  task: Pick<TaskDoc, 'assigneeIds'>,
  project: Pick<ProjectDoc, 'archived'> | null,
  canEdit: boolean,
  viewerId: string | null,
): boolean {
  if (canEdit) return true;
  return !!project && !project.archived && !!viewerId && task.assigneeIds.includes(viewerId);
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
