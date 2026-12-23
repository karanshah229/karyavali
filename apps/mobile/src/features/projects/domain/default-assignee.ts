/**
 * KD-41 J5 "Default assignee": the row's value and the choices of its menu. Pure: names come
 * from the caller (L2 names, "You" for the reader).
 */
import {
  DEFAULT_ASSIGNEE_CREATOR,
  liveDefaultAssignee,
  type DefaultAssignee,
  type PersonId,
} from '@karyavali/shared';

import type { MemberRow } from '@/features/members/domain/members';

export type DefaultAssigneeLabels = {
  none: string;
  creator: string;
  you: string;
  viewer: string;
  notOnApp: string;
};

export type DefaultAssigneeChoice = {
  /** 'none', 'creator' or the personId. */
  key: string;
  value: DefaultAssignee | null;
  label: string;
  detail: string | null;
};

/** The row's value. A person who has left reads as None (their entry is cleared too). */
export function defaultAssigneeValue(
  project: { memberIds: PersonId[]; defaultAssignee?: DefaultAssignee | null },
  viewerId: string | null,
  nameOf: (personId: string) => string,
  labels: DefaultAssigneeLabels,
): string {
  const value = liveDefaultAssignee(project);
  if (value === null) return labels.none;
  if (value === DEFAULT_ASSIGNEE_CREATOR) return labels.creator;
  return value === viewerId ? labels.you : nameOf(value);
}

/**
 * None, Whoever creates the task, then the project's people in Members order (you first, then
 * Owner, Members, Viewers, Pending). Pending and Viewer people say so, as in the people picker.
 */
export function defaultAssigneeChoices(
  rows: readonly MemberRow[],
  labels: DefaultAssigneeLabels,
): { general: DefaultAssigneeChoice[]; people: DefaultAssigneeChoice[] } {
  return {
    general: [
      { key: 'none', value: null, label: labels.none, detail: null },
      {
        key: DEFAULT_ASSIGNEE_CREATOR,
        value: DEFAULT_ASSIGNEE_CREATOR,
        label: labels.creator,
        detail: null,
      },
    ],
    people: rows.map((r) => ({
      key: r.personId,
      value: r.personId,
      label: r.isYou ? labels.you : r.name,
      detail: r.pending ? labels.notOnApp : r.role === 'viewer' ? labels.viewer : null,
    })),
  };
}
