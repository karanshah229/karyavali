import type { Column, PersonId } from './types';

/** responsibleIds = assigneeIds if not empty, else [creatorId] (My Tasks "Mine"). */
export function computeResponsibleIds(
  assigneeIds: readonly PersonId[] | null | undefined,
  creatorId: PersonId | null | undefined,
): PersonId[] {
  const assignees = [...new Set((assigneeIds ?? []).filter((id) => typeof id === 'string' && id))];
  if (assignees.length > 0) return assignees;
  return creatorId ? [creatorId] : [];
}

/** Default statuses of a new project: To do / In progress / Done (id `doing` kept for rules and old data, D17). */
export function defaultColumns(): Column[] {
  return [
    { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
    { id: 'doing', name: 'In progress', category: 'in_progress', order: 'a1' },
    { id: 'done', name: 'Done', category: 'done', order: 'a2' },
  ];
}
