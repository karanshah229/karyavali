/**
 * Groups of people (M3: G4; ux-spec 12A.17 P9, P10, T10 Group mode, E56, A66).
 *
 * people/{pid}/groups/{groupId}: private to the owner (rules: owner only,
 * name 1–40, at most 50 people). A group is never a member or an assignee:
 * picking it in T10 selects the people in it at that moment (`applyGroup`).
 * Groups are not offered for @mentions. Dormant contacts may be in a group
 * (create them with ensureDormantPerson first; offline, queue as E7).
 * A number change with "Move my tasks" also swaps the person in the caller's
 * groups (reassignPerson).
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import type { Group, PersonId } from './types';
import { ContractError } from './validation';

export const GROUP_LIMITS = { name: 40, maxPeople: 50 } as const;

function checkName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) throw new ContractError('required', 'name');
  const t = name.trim();
  if (t.length > GROUP_LIMITS.name) throw new ContractError('too_long', 'name');
  return t;
}

function checkPeople(ids: readonly PersonId[]): PersonId[] {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))];
  if (unique.length > GROUP_LIMITS.maxPeople)
    throw new ContractError('too_many', 'memberPersonIds');
  return unique;
}

/** A new group (T10 Group mode "Create"). */
export function buildGroup<TS = ServerTimeMarker>(
  input: { name: string; memberPersonIds: readonly PersonId[] },
  now?: TS,
): Group<TS> {
  const t = serverTimeOr(now);
  return {
    name: checkName(input.name),
    memberPersonIds: checkPeople(input.memberPersonIds),
    createdAt: t,
    updatedAt: t,
  };
}

/** P10 name field (saves on blur). */
export function renameGroup<TS = ServerTimeMarker>(
  name: string,
  now?: TS,
): { name: string; updatedAt: TS } {
  return { name: checkName(name), updatedAt: serverTimeOr(now) };
}

/** T10 "Add" in Group mode: add people (keeps order, no duplicates). */
export function addGroupPeople<TS = ServerTimeMarker>(
  group: Pick<Group<unknown>, 'memberPersonIds'>,
  personIds: readonly PersonId[],
  now?: TS,
): { memberPersonIds: PersonId[]; updatedAt: TS } {
  return {
    memberPersonIds: checkPeople([...group.memberPersonIds, ...personIds]),
    updatedAt: serverTimeOr(now),
  };
}

/** P10 "Remove from group". */
export function removeGroupPerson<TS = ServerTimeMarker>(
  group: Pick<Group<unknown>, 'memberPersonIds'>,
  personId: PersonId,
  now?: TS,
): { memberPersonIds: PersonId[]; updatedAt: TS } {
  return {
    memberPersonIds: group.memberPersonIds.filter((id) => id !== personId),
    updatedAt: serverTimeOr(now),
  };
}

/** The picker row's check: none, some ("–") or all of the group selected. */
export function groupSelectionState(
  group: Pick<Group<unknown>, 'memberPersonIds'>,
  selected: readonly PersonId[],
): 'none' | 'some' | 'all' {
  const people = group.memberPersonIds;
  if (people.length === 0) return 'none';
  const n = people.filter((id) => selected.includes(id)).length;
  return n === 0 ? 'none' : n === people.length ? 'all' : 'some';
}

/**
 * Tap a group in T10: selects everyone in it who isn't selected, or
 * deselects them all when all are selected. With `max` (10 assignees), a tap
 * that would pass the limit changes nothing and returns `limited: true`
 * ("{group} has {n} people. Up to 10 people can be assigned.").
 */
export function applyGroup(
  group: Pick<Group<unknown>, 'memberPersonIds'>,
  selected: readonly PersonId[],
  max?: number,
): { selected: PersonId[]; limited: boolean } {
  if (groupSelectionState(group, selected) === 'all')
    return {
      selected: selected.filter((id) => !group.memberPersonIds.includes(id)),
      limited: false,
    };
  const next = [...selected];
  for (const id of group.memberPersonIds) if (!next.includes(id)) next.push(id);
  if (max !== undefined && next.length > max) return { selected: [...selected], limited: true };
  return { selected: next, limited: false };
}

/** Swap a person for another in a group's list (number change); null when nothing changes. */
export function replaceGroupPerson(
  memberPersonIds: readonly PersonId[],
  fromPersonId: PersonId,
  toPersonId: PersonId,
): PersonId[] | null {
  if (!memberPersonIds.includes(fromPersonId)) return null;
  const out: PersonId[] = [];
  for (const id of memberPersonIds) {
    const v = id === fromPersonId ? toPersonId : id;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
