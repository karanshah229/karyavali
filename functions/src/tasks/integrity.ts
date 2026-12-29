/**
 * Pure planning of the server-maintained task and project fields. No
 * Firebase imports; the handlers do the I/O.
 */
import {
  computeResponsibleIds,
  inheritedIdsOf,
  dateOnlyInstantMs,
  floatingDateFor,
  isYmdKey,
  sortColumns,
  type Column,
} from '@karyavali/shared';
import { valuesEqual } from '../lib/equality';
import type { DocData } from '../audit/diff';

export interface ProjectInfo {
  columns: Column[];
  deletedColumns: Record<string, { name: string; category: string; movedTo?: string }>;
  /** Pending Status deletion instructions (before onProjectWrite has applied them). */
  columnMoves?: Record<string, string>;
}

/** Read the columns and deleted columns of a project document defensively. */
export function projectInfo(project: DocData | null | undefined): ProjectInfo {
  const columns = Array.isArray(project?.columns)
    ? (project.columns as unknown[]).filter(
        (c): c is Column =>
          c !== null &&
          typeof c === 'object' &&
          typeof (c as Column).id === 'string' &&
          typeof (c as Column).category === 'string',
      )
    : [];
  const deleted =
    project?.deletedColumns && typeof project.deletedColumns === 'object'
      ? (project.deletedColumns as ProjectInfo['deletedColumns'])
      : {};
  const moves =
    project?.columnMoves && typeof project.columnMoves === 'object'
      ? (project.columnMoves as Record<string, string>)
      : undefined;
  return moves
    ? { columns, deletedColumns: deleted, columnMoves: moves }
    : { columns, deletedColumns: deleted };
}

/**
 * Where tasks of a missing column go: the recorded/explicit target if it
 * still exists, else the first Status of the same type, else the first Not
 * started Status, else the first Status.
 */
export function fallbackColumn(
  columns: readonly Column[],
  preferredId: string | null | undefined,
  category: string | null | undefined,
): Column | null {
  const sorted = sortColumns(columns);
  return (
    sorted.find((c) => c.id === preferredId) ??
    sorted.find((c) => c.category === category) ??
    sorted.find((c) => c.category === 'open') ??
    sorted[0] ??
    null
  );
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

const DAY_SLACK_MS = 14 * 3_600_000;

/**
 * The floating `YYYY-MM-DD` a date-only value should carry (E60): the
 * client's own day when it is consistent with the instant (within ±14 h of
 * its 12:00 UTC), else the instant's UTC date. Null for timed or empty values.
 */
export function floatingDay(at: unknown, hasTime: unknown, given: unknown): string | null {
  const derived = floatingDateFor(at, hasTime === true);
  if (derived === null) return null;
  if (isYmdKey(given)) {
    const atMs = (at as { toMillis(): number }).toMillis?.() ?? Number(at);
    if (Math.abs(dateOnlyInstantMs(given) - atMs) <= DAY_SLACK_MS) return given;
  }
  return derived;
}

export interface ParentInfo {
  exists: boolean;
  ancestorIds: string[];
  /** KD-77: for the subtask's inheritedIds. */
  assigneeIds?: string[];
  inheritedIds?: string[];
}

export interface TaskFixPlan {
  /** Fields to write on the task (Function write, not audited), or null. */
  update: Record<string, unknown> | null;
  /** The parent change was rejected because it would form a cycle. */
  cycle: boolean;
  /** ancestorIds the task has after the fix. */
  ancestorIds: string[];
}

/** The Status a task is in, or goes to when its own is deleted or unknown. */
export function landingColumn(task: DocData, project: ProjectInfo): Column | null {
  const columnId = typeof task.columnId === 'string' ? task.columnId : null;
  const column = project.columns.find((c) => c.id === columnId);
  if (column) return column;
  const gone = columnId ? project.deletedColumns[columnId] : undefined;
  return fallbackColumn(
    project.columns,
    gone?.movedTo ?? (columnId ? project.columnMoves?.[columnId] : undefined),
    gone?.category ?? (task.statusCategory as string | undefined),
  );
}

/**
 * Fields the task should have but does not:
 * - column: a task in a deleted/unknown Status moves to its fallback;
 *   statusCategory always equals its Status's type;
 * - ancestorIds = parent's ancestorIds + parentId (parent change that would
 *   form a cycle is reverted and flagged with serverNote);
 * - inheritedIds = the people assigned to a task above it (KD-77); a rejected parent change
 *   leaves it to the write that puts the old parent back;
 * - responsibleIds = assignees, else [creator];
 * - deletedAt / parentId / archived are present, so equality queries match.
 * `nowSentinel` is stored in serverNote.at.
 */
export function planTaskFixes(
  taskId: string,
  before: DocData | null,
  after: DocData,
  project: ProjectInfo | null,
  parent: ParentInfo | null,
  nowSentinel: unknown,
): TaskFixPlan {
  const update: Record<string, unknown> = {};
  let cycle = false;

  if (project && project.columns.length > 0 && after.kind !== 'mirror') {
    const column = landingColumn(after, project);
    if (column && column.id !== after.columnId) update.columnId = column.id;
    if (column && after.statusCategory !== column.category) update.statusCategory = column.category;
  }

  const parentId = typeof after.parentId === 'string' && after.parentId ? after.parentId : null;
  let ancestorIds: string[] = [];
  if (parentId) {
    if (parentId === taskId || (parent?.ancestorIds ?? []).includes(taskId)) {
      cycle = true;
      const oldParent =
        before && typeof before.parentId === 'string' && before.parentId !== parentId
          ? before.parentId
          : null;
      ancestorIds = oldParent ? stringArray(before?.ancestorIds) : [];
      update.parentId = oldParent;
      update.serverNote = { code: 'parent_cycle', at: nowSentinel };
    } else {
      ancestorIds = [...(parent?.exists ? parent.ancestorIds : []), parentId];
    }
  }
  if (!Array.isArray(after.ancestorIds) || !valuesEqual(after.ancestorIds, ancestorIds))
    update.ancestorIds = ancestorIds;
  if (!cycle && after.kind !== 'mirror') {
    const inheritedIds = parentId && parent?.exists ? inheritedIdsOf(parent) : [];
    if (!valuesEqual(after.inheritedIds ?? [], inheritedIds)) update.inheritedIds = inheritedIds;
  }

  if (after.kind !== 'mirror') {
    const want = computeResponsibleIds(
      stringArray(after.assigneeIds),
      typeof after.creatorId === 'string' ? after.creatorId : null,
    );
    if (!Array.isArray(after.responsibleIds) || !valuesEqual(after.responsibleIds, want))
      update.responsibleIds = want;
  }

  if (after.kind !== 'mirror' && !isSet(after.movedTo)) {
    // M3 (E60): floating day of a date-only due / start date.
    for (const [at, hasTime, key] of [
      ['dueAt', 'dueHasTime', 'dueDate'],
      ['startAt', 'startHasTime', 'startDate'],
    ] as const) {
      const want = floatingDay(after[at], after[hasTime], after[key]);
      if ((after[key] ?? null) !== want) update[key] = want;
    }
    // M3 (12A.14): removing the due date stops the repeat.
    if (isSet(after.recurrence) && !isSet(after.dueAt)) update.recurrence = null;
  }

  if (!('deletedAt' in after)) update.deletedAt = null;
  if (!('parentId' in after)) update.parentId = null;
  if (typeof after.archived !== 'boolean') update.archived = false;

  return { update: Object.keys(update).length > 0 ? update : null, cycle, ancestorIds };
}

export interface ColumnChange {
  removed: { id: string; name: string; category: string; movedTo: Column }[];
  /** Columns whose type changed: tasks in them need the new statusCategory. */
  retyped: Column[];
  removedTags: { id: string; name: string; color: string }[];
  /** Project fields to write (deletedColumns.*, deletedTags.*, columnMoves cleared). */
  projectUpdate: Record<string, unknown> | null;
}

/**
 * What a project write means for its tasks: deleted Statuses (with the
 * column their tasks move to, from `columnMoves` or the fallback), Statuses
 * whose type changed, and deleted tags. `deleteSentinel` clears columnMoves.
 */
export function planProjectChanges(
  before: DocData | null,
  after: DocData | null,
  deleteSentinel: unknown,
): ColumnChange {
  const empty: ColumnChange = { removed: [], retyped: [], removedTags: [], projectUpdate: null };
  if (!before || !after) return empty;
  const b = projectInfo(before).columns;
  const a = projectInfo(after).columns;
  const moves =
    after.columnMoves && typeof after.columnMoves === 'object'
      ? (after.columnMoves as Record<string, unknown>)
      : null;
  const update: Record<string, unknown> = {};

  const removed: ColumnChange['removed'] = [];
  for (const col of b) {
    if (a.some((c) => c.id === col.id)) continue;
    const wanted = moves?.[col.id];
    const target = fallbackColumn(a, typeof wanted === 'string' ? wanted : null, col.category);
    if (!target) continue;
    removed.push({ id: col.id, name: col.name, category: col.category, movedTo: target });
    update[`deletedColumns.${col.id}`] = {
      name: col.name,
      category: col.category,
      movedTo: target.id,
    };
  }
  const retyped = a.filter((col) => {
    const old = b.find((c) => c.id === col.id);
    return old !== undefined && old.category !== col.category;
  });

  const tagsOf = (d: DocData): Record<string, { name: string; color: string }> =>
    d.tags && typeof d.tags === 'object'
      ? (d.tags as Record<string, { name: string; color: string }>)
      : {};
  const bt = tagsOf(before);
  const at = tagsOf(after);
  const removedTags = Object.keys(bt)
    .filter((id) => !(id in at))
    .map((id) => ({ id, name: bt[id]?.name ?? '', color: bt[id]?.color ?? '' }));
  for (const t of removedTags) update[`deletedTags.${t.id}`] = { name: t.name, color: t.color };

  if ('columnMoves' in after) update.columnMoves = deleteSentinel;
  return {
    removed,
    retyped,
    removedTags,
    projectUpdate: Object.keys(update).length > 0 ? update : null,
  };
}
