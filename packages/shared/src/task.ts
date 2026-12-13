import { BUILT_IN_TEMPLATE_TEXT } from './builtInText';
import type { Locale } from './locale';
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
