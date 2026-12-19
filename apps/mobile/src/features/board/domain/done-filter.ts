/**
 * J4 "Completion" filter (D5, F-5c; KD-10.7): one choice of All, Not done or Done, the same radio
 * group as My Tasks and Search (audit P17). Stored as before in `BoardFilters.categories` (and
 * saved filters' `statusTypes`): Not done is Not started + In progress, All is every category.
 * Pure, unit-tested (done-filter.test.ts).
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

export type CompletionChoice = 'all' | DoneChoice;
export const COMPLETION_CHOICES: readonly CompletionChoice[] = ['all', 'not_done', 'done'];

/** Which row of the Completion group is checked (an old partial filter counts as its side). */
export function completionChoice(categories: readonly StatusCategory[]): CompletionChoice {
  const notDone = doneChoiceSelected(categories, 'not_done');
  const done = doneChoiceSelected(categories, 'done');
  if (notDone && done) return 'all';
  return done ? 'done' : 'not_done';
}

/** The categories a Completion row stands for; All is the default (every category). */
export function completionCategories(choice: CompletionChoice): StatusCategory[] {
  return choice === 'all' ? [...CATS.not_done, ...CATS.done] : [...CATS[choice]];
}

/** Summary words for a saved filter's default name; null when nothing is filtered out. */
export function doneFilterLabel(categories: readonly StatusCategory[]): string | null {
  if (categories.length >= 3) return null;
  return DONE_CHOICES.filter((c) => doneChoiceSelected(categories, c))
    .map((c) => BS.filters.completion[c])
    .join(', ');
}
