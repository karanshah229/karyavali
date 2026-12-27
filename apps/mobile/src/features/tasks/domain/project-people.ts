import type { TaskDoc } from '@/data/types';

import { foldText } from './text';

/**
 * The Project and People choices of the My Tasks and Search filters (KD-90). Several picks in one
 * section mean "any of these"; the sections combine with "and". No picks = everything.
 */
export type Picks = { projectIds: readonly string[]; personIds: readonly string[] };

export const NO_PICKS: Picks = { projectIds: [], personIds: [] };

/** Which people a task counts for. */
export type PeopleOf = (task: TaskDoc) => readonly string[];

/** Search: as the project screen's Assignee filter. */
export const assignedPeople: PeopleOf = (t) => t.assigneeIds ?? [];

/**
 * My Tasks: everything there is mine already, so a person is who created the task or shares it
 * with me (is assigned too).
 */
export const involvedPeople: PeopleOf = (t) => [t.creatorId, ...(t.assigneeIds ?? [])];

export function matchesPicks(task: TaskDoc, picks: Picks, peopleOf: PeopleOf): boolean {
  if (picks.projectIds.length > 0 && !picks.projectIds.includes(task.projectId)) return false;
  return picks.personIds.length === 0 || peopleOf(task).some((id) => picks.personIds.includes(id));
}

/** Sections with a pick: what the badge on the filter icon counts. */
export function countPicks(picks: Picks): number {
  return (picks.projectIds.length > 0 ? 1 : 0) + (picks.personIds.length > 0 ? 1 : 0);
}

/**
 * What the sections offer: the projects and people of the tasks in the list, plus everything
 * picked, so a pick that no longer has a task (or can't be seen any more) can be taken off.
 */
export function pickChoices(tasks: readonly TaskDoc[], picks: Picks, peopleOf: PeopleOf): Picks {
  const projectIds = new Set(picks.projectIds);
  const personIds = new Set(picks.personIds);
  for (const t of tasks) {
    projectIds.add(t.projectId);
    for (const id of peopleOf(t)) if (id) personIds.add(id);
  }
  return { projectIds: [...projectIds], personIds: [...personIds] };
}

/** The names with `search` anywhere in them, whatever the case and accents. */
export function searchByName<T extends { name: string }>(list: readonly T[], search: string): T[] {
  const q = foldText(search.trim());
  return q ? list.filter((x) => foldText(x.name).includes(q)) : [...list];
}

export function togglePick(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}
