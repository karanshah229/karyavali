/**
 * J4 "Completion" filter (D5, F-5c): the filter on status types became two chips, Not done and
 * Done. Stored as before in `BoardFilters.categories` (and saved filters' `statusTypes`): Not done
 * is Not started + In progress. Pure, unit-tested (done-filter.test.ts).
 */
import type { StatusCategory } from '@karyavali/shared';

import { BS } from '../strings';

export type DoneChoice = 'not_done' | 'done';
export const DONE_CHOICES: readonly DoneChoice[] = ['not_done', 'done'];

const CATS: Record<DoneChoice, readonly StatusCategory[]> = {
  not_done: ['open', 'in_progress'],
  done: ['done'],
};

export function doneChoiceSelected(
  categories: readonly StatusCategory[],
  choice: DoneChoice,
): boolean {
  return CATS[choice].some((c) => categories.includes(c));
}

/** The categories after tapping a chip; null when that would hide every task (never allowed). */
export function toggleDoneChoice(
  categories: readonly StatusCategory[],
  choice: DoneChoice,
): StatusCategory[] | null {
  const on = doneChoiceSelected(categories, choice);
  const next = on
    ? categories.filter((c) => !CATS[choice].includes(c))
    : [...categories, ...CATS[choice].filter((c) => !categories.includes(c))];
  return next.length > 0 ? next : null;
}

/** Summary words for a saved filter's default name; null when nothing is filtered out. */
export function doneFilterLabel(categories: readonly StatusCategory[]): string | null {
  if (categories.length >= 3) return null;
  return DONE_CHOICES.filter((c) => doneChoiceSelected(categories, c))
    .map((c) => BS.filters.completion[c])
    .join(', ');
}
