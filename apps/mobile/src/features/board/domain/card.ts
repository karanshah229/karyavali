import { shortTaskId, type Column, type Tag } from '@karyavali/shared';

import { formatDueDate, isDueToday, isOverdue } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { BS } from '../strings';

export type CardTag = { id: string; name: string; color: string };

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
};

const MAX_TAGS = 2;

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
  const kids = ctx.children.get(task.id) ?? [];
  const subtasks =
    kids.length > 0
      ? { done: kids.filter((k) => k.statusCategory === 'done').length, total: kids.length }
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
    subtasks ? fmt(BS.card.subtasks, { n: subtasks.done, m: subtasks.total }) : null,
    checklist ? fmt(BS.card.checklist, { n: checklist.done, m: checklist.total }) : null,
    allTags.length > 0 ? fmt(BS.card.tags, { list: allTags.map((t) => t.name).join(', ') }) : null,
    failed ? BS.card.notSaved : null,
  ];

  return {
    id: task.id,
    projectId: task.projectId,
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
    label: parts.filter(Boolean).join('. '),
  };
}
