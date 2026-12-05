import type { Href } from 'expo-router';

/** J20 Rules of a project. */
export function rulesHref(projectId: string): Href {
  return `/project/${encodeURIComponent(projectId)}/rules` as Href;
}

/** J21 Edit rule (`ruleId` = 'new' for a new rule; `example` prefills an empty-state example). */
export function editRuleHref(projectId: string, ruleId: string, example?: string): Href {
  const base = `/project/${encodeURIComponent(projectId)}/rules/${encodeURIComponent(ruleId)}`;
  return (example ? `${base}?example=${encodeURIComponent(example)}` : base) as Href;
}

/** J18 Fields of a project. */
export function fieldsHref(projectId: string): Href {
  return `/project/${encodeURIComponent(projectId)}/fields` as Href;
}
