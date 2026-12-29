/** The My Tasks Table (KD-68): its columns, its own sort, and which rows are drawn. */
import { sortValue } from '@/data/board';
import type { TaskDoc } from '@/data/types';
import {
  headerSortKey,
  TABLE_COLUMNS,
  type TableColumn,
  type TableSort,
} from '@/features/board/domain/table';

/** What the Table can be sorted by. No "Manual": that order belongs to a project. */
export const TABLE_SORTS = [
  'dueAt',
  'priority',
  'title',
  'project',
  'createdAt',
  'updatedAt',
] as const;
export type MyTableSort = { sort: (typeof TABLE_SORTS)[number]; direction: 'asc' | 'desc' };

export const DEFAULT_TABLE_SORT: MyTableSort = { sort: 'dueAt', direction: 'asc' };

/** No custom fields: two projects can have a field "Cost" of a different type. */
export const MY_TABLE_COLUMNS: readonly TableColumn[] = ['project', ...TABLE_COLUMNS];
const DEFAULT_COLUMNS: readonly TableColumn[] = ['project', 'status', 'due', 'priority'];

/** The columns after "Task", in their fixed order; ones this version doesn't know are left out. */
export function myTableColumns(stored: readonly string[] | null | undefined): TableColumn[] {
  const chosen: readonly string[] = stored ?? DEFAULT_COLUMNS;
  return MY_TABLE_COLUMNS.filter((c) => chosen.includes(c));
}

const isTableSort = (key: string | null | undefined): key is MyTableSort['sort'] =>
  (TABLE_SORTS as readonly (string | null | undefined)[]).includes(key);

/** The stored sort; the default without one, or with one this version doesn't know. */
export function myTableSort(stored: { sort: string; direction: string } | undefined): MyTableSort {
  if (!stored || !isTableSort(stored.sort)) return DEFAULT_TABLE_SORT;
  return { sort: stored.sort, direction: stored.direction === 'desc' ? 'desc' : 'asc' };
}

/** A tap on a header: ascending, then descending, then ascending again. Null: it doesn't sort. */
export function nextTableSort(current: TableSort, header: TableColumn | 'task') {
  const sort = headerSortKey(header);
  if (!isTableSort(sort)) return null;
  const turn = current.sort === sort && current.direction === 'asc';
  return { sort, direction: turn ? 'desc' : 'asc' } satisfies MyTableSort;
}

/**
 * All rows by one column, also pinned, waiting and completed ones. Without a value (no due date, a
 * project this phone doesn't know): last, in both directions. Equal ones keep the order they have.
 */
export function sortTable(
  tasks: readonly TaskDoc[],
  { sort, direction }: MyTableSort,
  projectNames: Readonly<Record<string, string>>,
): TaskDoc[] {
  const value = (t: TaskDoc): string | number | null =>
    sort === 'title'
      ? t.title
      : sort === 'project'
        ? projectNames[t.projectId] || null
        : sortValue(t, sort);
  const compare = (a: string | number, b: string | number) =>
    typeof a === 'string' || typeof b === 'string'
      ? String(a).localeCompare(String(b), undefined, { sensitivity: 'base' })
      : a - b;
  const turn = direction === 'desc' ? -1 : 1;
  return tasks
    .map((task) => ({ task, v: value(task) }))
    .sort((a, b) =>
      a.v === null || b.v === null
        ? Number(a.v === null) - Number(b.v === null)
        : compare(a.v, b.v) * turn,
    )
    .map(({ task }) => task);
}

/** Rows are added and dropped this many at a time, so most scroll events change nothing. */
const STEP = 8;

/** The row at the top of the screen, rounded down to a step. */
export const topRow = (offset: number, rowHeight: number) =>
  Math.floor(Math.max(0, offset) / rowHeight / STEP) * STEP;

/** Drawing new rows takes the phone about this long (ms), so it starts that much earlier. */
const DRAW_MS = 180;

/** How many rows ahead to draw at this speed (px per ms, negative is up): at most one screen. */
export function rowsAhead(speed: number, viewport: number, rowHeight: number): number {
  const screen = Math.max(1, Math.ceil(viewport / rowHeight));
  const rows = Math.round((speed * DRAW_MS) / rowHeight / STEP) * STEP;
  return Math.max(-screen, Math.min(screen, rows)) || 0;
}

/**
 * The rows to draw, from `start` up to `end`: the ones on screen, half a screen above and a whole
 * one below, all moved by `ahead` while the list flies. Near the end it is always the last rows,
 * also when the list just got shorter.
 */
export function rowWindow(p: {
  top: number;
  ahead?: number;
  viewport: number;
  rowHeight: number;
  count: number;
}): { start: number; end: number } {
  const screen = Math.max(1, Math.ceil(p.viewport / p.rowHeight));
  const above = Math.ceil(screen / 2);
  const size = above + STEP + screen * 2;
  const start = Math.max(0, Math.min(p.top - above + (p.ahead ?? 0), p.count - size));
  return { start, end: Math.min(p.count, start + size) };
}
