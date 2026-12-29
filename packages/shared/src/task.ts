import { BUILT_IN_TEMPLATE_TEXT } from './builtInText';
import type { Locale } from './locale';
import { personalProjectId } from './paths';
import type { Column, PersonId } from './types';

/**
 * responsibleIds = assigneeIds if not empty, else [creatorId]: what My Tasks loads. "Mine" is less
 * than that, see `isMyTask`.
 */
export function computeResponsibleIds(
  assigneeIds: readonly PersonId[] | null | undefined,
  creatorId: PersonId | null | undefined,
): PersonId[] {
  const assignees = [...new Set((assigneeIds ?? []).filter((id) => typeof id === 'string' && id))];
  if (assignees.length > 0) return assignees;
  return creatorId ? [creatorId] : [];
}

/**
 * My Tasks "Mine" (KD-99): assigned to me, or in my own Personal project, where nobody has to be
 * assigned. A task I created elsewhere without an assignee is not mine.
 */
export function isMyTask(
  task: { projectId: string; assigneeIds?: readonly PersonId[] | null },
  personId: PersonId | null,
): boolean {
  if (!personId) return false;
  const assignees = task.assigneeIds ?? [];
  if (assignees.includes(personId)) return true;
  return assignees.length === 0 && task.projectId === personalProjectId(personId);
}

/**
 * `inheritedIds` of a subtask of `parent`: the people assigned to it or to a task above it
 * (KD-77). Sorted, so the app and the server write the same list.
 */
export function inheritedIdsOf(
  parent:
    | {
        assigneeIds?: readonly PersonId[] | null;
        inheritedIds?: readonly PersonId[] | null;
      }
    | null
    | undefined,
): PersonId[] {
  return [...new Set([...(parent?.assigneeIds ?? []), ...(parent?.inheritedIds ?? [])])].sort();
}

/** The field for a new subtask; nothing when nobody is assigned above it. */
export function inheritedField(parent: Parameters<typeof inheritedIdsOf>[0]): {
  inheritedIds?: PersonId[];
} {
  const inheritedIds = inheritedIdsOf(parent);
  return inheritedIds.length ? { inheritedIds } : {};
}

/**
 * Default statuses of a new project: To do / In progress / Done (id `doing` kept for rules and old
 * data, D17), named in the creator's language with the built-in templates' words (D16; "Offen /
 * In Arbeit / Erledigt" in German). After that they are data and never translated again.
 */
export function defaultColumns(locale: Locale = 'en'): Column[] {
  const dict = locale === 'en' ? undefined : BUILT_IN_TEMPLATE_TEXT[locale];
  const tr = (v: string) => dict?.[v] ?? v;
  return [
    { id: 'todo', name: tr('To do'), category: 'open', order: 'a0' },
    { id: 'doing', name: tr('In progress'), category: 'in_progress', order: 'a1' },
    { id: 'done', name: tr('Done'), category: 'done', order: 'a2' },
  ];
}
