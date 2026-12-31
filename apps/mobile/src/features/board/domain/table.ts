/**
 * J14 Table view and J17 Columns (ux-spec 12A.10; decisions-log 2026-12-05: show/hide only, fixed
 * order). Column set, header sort (the same setting as J4 "Sort by"), cell text and the row's
 * screen-reader label. Pure, unit-tested (table.test.ts).
 */
import {
  liveFieldDef,
  liveFieldDefs,
  shortTaskId,
  SORTABLE_FIELD_TYPES,
  type FieldDef,
  type Tag,
} from '@karyavali/shared';

import type { BoardFilters, SortKey } from '@/data/board';
import { formatDueDate, isOverdue, taskDueHasTime, taskDueMs, taskStartMs } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { TaskDoc } from '@/data/types';
import { fieldDisplay } from '@/features/fields/domain/field-format';
import { repeatOf, repeatsLine, repeatSummary } from '@/features/tasks/domain/repeat';
import { formatDuration, spokenDuration } from '@/features/tasks/domain/time-spent';
import { fmt, formatDate } from '@/i18n';

import { LS } from '../m3-strings';
import { BS } from '../strings';

/** Every column after the frozen "Task" column, in their fixed order. */
export const TABLE_COLUMNS = [
  'status',
  'due',
  'priority',
  'assignees',
  'tags',
  'start',
  'time',
  'subtasks',
  'created',
  'updated',
  'id',
] as const;
export type BuiltInColumn = (typeof TABLE_COLUMNS)[number];
/** M4: a custom field column, key `field-{fieldId}` (12B.6), off by default, after the built-ins. */
export type FieldColumn = `field-${string}`;
/** KD-68: `project` is a column of My Tasks only. */
export type TableColumn = BuiltInColumn | 'project' | FieldColumn;
type FixedColumn = Exclude<TableColumn, FieldColumn>;

type FieldDefs = Record<string, FieldDef<unknown>> | null | undefined;

/** The field id of a `field-{id}` column, else null. */
export function fieldOfColumn(c: string): string | null {
  return c.startsWith('field-') && c.length > 6 ? c.slice(6) : null;
}

/** Field columns of the project, in J18 order. */
export function fieldColumns(fieldDefs: FieldDefs): FieldColumn[] {
  return liveFieldDefs(fieldDefs).map(([id]) => `field-${id}` as FieldColumn);
}

/** Header title of any column (fields by name). */
export function columnTitle(c: TableColumn, fieldDefs?: FieldDefs): string {
  const f = fieldOfColumn(c);
  if (f) return liveFieldDef(fieldDefs, f)?.name ?? '';
  return COLUMN_TITLES[c as FixedColumn];
}

export const COLUMN_TITLES: Record<FixedColumn, string> = {
  get project() {
    return LS.table.project;
  },
  get status() {
    return LS.table.status;
  },
  get due() {
    return LS.table.due;
  },
  get priority() {
    return LS.table.priority;
  },
  get assignees() {
    return LS.table.assignees;
  },
  get tags() {
    return LS.table.tags;
  },
  get start() {
    return LS.table.start;
  },
  get time() {
    return LS.table.time;
  },
  get subtasks() {
    return LS.table.subtasks;
  },
  get created() {
    return LS.table.created;
  },
  get updated() {
    return LS.table.updated;
  },
  get id() {
    return LS.table.id;
  },
};

/** Default columns: Status, Due date, Priority, and Assignees in projects with 2+ people. */
export function defaultColumns(peopleCount: number): BuiltInColumn[] {
  return peopleCount >= 2
    ? ['status', 'due', 'priority', 'assignees']
    : ['status', 'due', 'priority'];
}

/** Visible columns in the fixed order (stored choice, else the defaults; unknown keys dropped). */
export function visibleColumns(
  stored: readonly string[] | null | undefined,
  peopleCount: number,
  fieldDefs?: FieldDefs,
): TableColumn[] {
  const chosen = new Set<string>(stored ?? defaultColumns(peopleCount));
  return [
    ...TABLE_COLUMNS.filter((c) => chosen.has(c)),
    ...fieldColumns(fieldDefs).filter((c) => chosen.has(c)),
  ];
}

/** J17 switch: show or hide one column; keeps the fixed order (`builtIns`: My Tasks has its own). */
export function toggleColumn(
  current: readonly TableColumn[],
  column: TableColumn,
  on: boolean,
  fieldDefs?: FieldDefs,
  builtIns: readonly TableColumn[] = TABLE_COLUMNS,
): TableColumn[] {
  const set = new Set<string>(current);
  if (on) set.add(column);
  else set.delete(column);
  return [
    ...builtIns.filter((c) => set.has(c)),
    ...fieldColumns(fieldDefs).filter((c) => set.has(c)),
  ];
}

// ---------- header sort ----------

/** What a Table is sorted by: a J4 sort, or in My Tasks also by project (KD-68). */
export type TableSort = { sort: SortKey | 'project'; direction: 'asc' | 'desc' };

/** Which J4 sort a header stands for ("Task" = title). Other columns don't sort. */
export const HEADER_SORT: Partial<Record<FixedColumn | 'task', TableSort['sort']>> = {
  task: 'title',
  project: 'project',
  due: 'dueAt',
  priority: 'priority',
  created: 'createdAt',
  updated: 'updatedAt',
};

/** Header tap: ascending, then descending, then back to Manual. */
/** The J4 sort a header stands for: built-ins, and Number, Date and Select field columns. */
export function headerSortKey(
  header: TableColumn | 'task',
  fieldDefs?: FieldDefs,
): TableSort['sort'] | null {
  const f = fieldOfColumn(header);
  if (f) {
    const def = liveFieldDef(fieldDefs, f);
    return def && SORTABLE_FIELD_TYPES.includes(def.type) ? `field:${f}` : null;
  }
  return HEADER_SORT[header as FixedColumn | 'task'] ?? null;
}

export function nextHeaderSort(
  filters: Pick<BoardFilters, 'sort' | 'direction'>,
  header: TableColumn | 'task',
  fieldDefs?: FieldDefs,
): Pick<BoardFilters, 'sort' | 'direction'> | null {
  const key = headerSortKey(header, fieldDefs);
  if (!key || key === 'project') return null;
  if (filters.sort !== key) return { sort: key, direction: 'asc' };
  if (filters.direction === 'asc') return { sort: key, direction: 'desc' };
  return { sort: 'manual', direction: 'asc' };
}

/** "asc" / "desc" when this header is the current sort, else null. */
export function headerSortState(
  filters: TableSort,
  header: TableColumn | 'task',
  fieldDefs?: FieldDefs,
): 'asc' | 'desc' | null {
  const key = headerSortKey(header, fieldDefs);
  return key && filters.sort === key ? filters.direction : null;
}

/** Header label for screen readers: "Sort by Due date. Sorted ascending." */
export function headerLabel(
  filters: TableSort,
  header: TableColumn | 'task',
  fieldDefs?: FieldDefs,
): string {
  const title = header === 'task' ? LS.table.task : columnTitle(header, fieldDefs);
  if (!headerSortKey(header, fieldDefs)) return title;
  const state = headerSortState(filters, header, fieldDefs);
  return [
    fmt(LS.table.sortBy, { column: title }),
    state === 'asc' ? LS.table.sortedAsc : state === 'desc' ? LS.table.sortedDesc : null,
  ]
    .filter(Boolean)
    .join(' ');
}

// ---------- cells ----------

export type CellContext = {
  projectKey: string;
  /** KD-68: for the Project column. */
  projectName?: string;
  statusName(columnId: string, category: TaskDoc['statusCategory']): string;
  tags: Record<string, Tag>;
  personName(id: string): string;
  nowMs: number;
  /** M4: field definitions for field columns. */
  fieldDefs?: FieldDefs;
};

export type Cell = {
  text: string;
  tone?: 'destructive' | 'muted';
  /** The repeat icon before the text (Due). */
  repeats?: boolean;
  /** Spoken value for the row label (null = leave the column out). */
  spoken: string | null;
};

const EMPTY: Cell = {
  get text() {
    return LS.table.empty;
  },
  tone: 'muted',
  spoken: null,
};

function dayMonth(ms: number): string {
  return formatDate(ms, { day: 'numeric', month: 'short' });
}

const linked = (t: Pick<TaskDoc, 'kind'>) => t.kind === 'mirror';

/** Text of one cell. Linked tasks show only status and the shared due date (12A.10). */
export function tableCell(task: TaskDoc, column: TableColumn, ctx: CellContext): Cell {
  const fieldId = fieldOfColumn(column);
  if (fieldId) {
    // M4 (12B.6): Text first line, Number formatted, Date "5 Dec", Select option, "Yes"/"No".
    const def = liveFieldDef(ctx.fieldDefs, fieldId);
    if (!def || linked(task)) return EMPTY;
    const text = fieldDisplay(def, task.fields?.[fieldId], { short: true });
    if (text === null) return EMPTY;
    const first = text.split(/\r?\n/)[0] ?? text;
    return { text: first, spoken: `${def.name} ${text}` };
  }
  switch (column as FixedColumn) {
    case 'project':
      return ctx.projectName ? { text: ctx.projectName, spoken: ctx.projectName } : EMPTY;
    case 'status': {
      const name = ctx.statusName(task.columnId, task.statusCategory);
      return { text: name, spoken: name };
    }
    case 'due': {
      const ms = taskDueMs(task);
      const repeating = task.statusCategory === 'done' ? null : repeatOf(task);
      if (ms == null)
        return repeating
          ? { text: repeatSummary(repeating), spoken: repeatsLine(repeating), repeats: true }
          : EMPTY;
      const label = formatDueDate(ms, ctx.nowMs);
      const overdue =
        task.statusCategory !== 'done' && isOverdue(ms, taskDueHasTime(task), ctx.nowMs);
      return {
        text: label,
        tone: overdue ? 'destructive' : undefined,
        spoken: overdue ? `${label}, ${LS.table.overdue}` : label,
        repeats: !!repeating,
      };
    }
    case 'priority': {
      if (linked(task) || !task.priority) return { ...EMPTY, spoken: null };
      const word = BS.priority[task.priority];
      return { text: word, spoken: word };
    }
    case 'assignees': {
      if (linked(task) || task.assigneeIds.length === 0) return EMPTY;
      const names = task.assigneeIds.map(ctx.personName);
      const shown = names.slice(0, 2).join(', ');
      return {
        text: names.length > 2 ? `${shown} +${names.length - 2}` : shown,
        spoken: names.join(', '),
      };
    }
    case 'tags': {
      const names = linked(task)
        ? []
        : task.tagIds.map((id) => ctx.tags[id]?.name).filter((n): n is string => !!n);
      if (names.length === 0) return EMPTY;
      return {
        text: names.length > 1 ? `${names[0]} +${names.length - 1}` : (names[0] as string),
        spoken: names.join(', '),
      };
    }
    case 'start': {
      const ms = linked(task) ? null : taskStartMs(task);
      if (ms == null) return EMPTY;
      const label = formatDueDate(ms, ctx.nowMs);
      return { text: label, spoken: label };
    }
    case 'time': {
      const m = linked(task) ? 0 : (task.timeLoggedMinutes ?? 0);
      if (m <= 0) return EMPTY;
      return { text: formatDuration(m), spoken: spokenDuration(m) };
    }
    case 'subtasks': {
      const total = linked(task) ? 0 : (task.subtaskCount ?? 0);
      if (total <= 0) return EMPTY;
      const text = `${task.subtaskDoneCount ?? 0}/${total}`;
      return { text, spoken: text };
    }
    case 'created':
    case 'updated': {
      if (linked(task) && column === 'updated') return EMPTY;
      const ms = millis(column === 'created' ? task.createdAt : task.updatedAt);
      if (ms == null) return EMPTY;
      return { text: dayMonth(ms), spoken: dayMonth(ms) };
    }
    case 'id': {
      const id = linked(task)
        ? (task.snapshot?.shortId ?? null)
        : shortTaskId(ctx.projectKey, task.number);
      return id ? { text: id, spoken: id } : EMPTY;
    }
  }
}

const SPOKEN_PART: Record<FixedColumn, string> = {
  get project() {
    return LS.table.projectPart;
  },
  get status() {
    return LS.table.statusPart;
  },
  get due() {
    return LS.table.duePart;
  },
  get priority() {
    return LS.table.priorityPart;
  },
  get assignees() {
    return LS.table.assignedPart;
  },
  get tags() {
    return LS.table.tagsPart;
  },
  get start() {
    return LS.table.startPart;
  },
  get time() {
    return LS.table.timePart;
  },
  get subtasks() {
    return LS.table.subtasksPart;
  },
  get created() {
    return LS.table.createdPart;
  },
  get updated() {
    return LS.table.updatedPart;
  },
  get id() {
    return LS.table.idPart;
  },
};

/**
 * Row label with every visible column, including the ones scrolled off screen: "Buy router.
 * Status Doing. Due Friday, overdue. Priority High. Assigned to Amit."
 */
export function tableRowLabel(
  task: TaskDoc,
  columns: readonly TableColumn[],
  ctx: CellContext,
): string {
  const parts = [task.title];
  for (const c of columns) {
    const cell = tableCell(task, c, ctx);
    if (!cell.spoken) continue;
    parts.push(
      fieldOfColumn(c) ? cell.spoken : fmt(SPOKEN_PART[c as FixedColumn], { value: cell.spoken }),
    );
  }
  return parts.map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ');
}

/** Which cells open a picker (editors) rather than T3. Linked tasks: Status only. */
export function editableCell(
  task: Pick<TaskDoc, 'kind' | 'recurrence'>,
  column: TableColumn,
): 'status' | 'due' | 'priority' | 'assignees' | 'tags' | null {
  if (linked(task)) return column === 'status' ? 'status' : null;
  if (fieldOfColumn(column)) return null;
  if (column === 'due' && repeatOf(task)) return null;
  return column === 'status' ||
    column === 'due' ||
    column === 'priority' ||
    column === 'assignees' ||
    column === 'tags'
    ? column
    : null;
}
