/**
 * J7 Add / Edit status (D5): the sheet asks only for a name, a place and one switch "Counts as
 * done". The stored type (statusCategory) is derived here; the data model is unchanged.
 * Pure, unit-tested (status-form.test.ts).
 */
import {
  canChangeColumnCategory,
  sortColumns,
  type Column,
  type StatusCategory,
} from '@karyavali/shared';

/**
 * The type a status gets from the switch. On → done. Off → an existing not-done type is kept;
 * otherwise Not started when it is (or goes) first, else In progress.
 */
export function categoryFor(
  countsAsDone: boolean,
  opts: { first: boolean; current?: StatusCategory | null },
): StatusCategory {
  if (countsAsDone) return 'done';
  if (opts.current && opts.current !== 'done') return opts.current;
  return opts.first ? 'open' : 'in_progress';
}

/** Why the switch can't be flipped, or null when it can (the project rule of shared templates). */
export type SwitchLock = 'only_done' | 'only_start' | null;

export function switchLock(
  columns: readonly Column[],
  editing: Column | null,
  first: boolean,
): SwitchLock {
  if (!editing) return null;
  const on = editing.category === 'done';
  const flipped = categoryFor(!on, { first, current: on ? null : editing.category });
  if (canChangeColumnCategory(columns, editing.id, flipped) === null) return null;
  return on ? 'only_done' : 'only_start';
}

/** The status a column currently sits after (null = first). */
export function placeOf(columns: readonly Column[], columnId: string): string | null {
  const sorted = sortColumns(columns);
  const i = sorted.findIndex((c) => c.id === columnId);
  return i > 0 ? (sorted[i - 1]?.id ?? null) : null;
}
