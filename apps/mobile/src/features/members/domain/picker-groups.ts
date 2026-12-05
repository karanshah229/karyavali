/**
 * T10 "Groups" section and Group mode (ux-spec 12A.17). Pure; unit-tested. Selection rules come
 * from `@karyavali/shared` groups.ts (`applyGroup`, `groupSelectionState`).
 */
import { applyGroup, GROUP_LIMITS, groupSelectionState } from '@karyavali/shared';

import type { PickedPerson } from './picker';

export type PickerGroup = { id: string; name: string; memberPersonIds: string[] };

export const GROUPS_SHOWN = 3;
export const MAX_GROUP_PEOPLE = GROUP_LIMITS.maxPeople;

function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Groups to list: name matches when searching; without a search the first three (then "Show all
 * {n}"), all of them once expanded. Groups with nobody left to add (Add mode) still show.
 */
export function visibleGroups(
  groups: readonly PickerGroup[],
  query: string,
  expanded: boolean,
): { rows: PickerGroup[]; more: number } {
  const q = fold(query.trim());
  const matching = q ? groups.filter((g) => fold(g.name).includes(q)) : [...groups];
  if (q || expanded || matching.length <= GROUPS_SHOWN) return { rows: matching, more: 0 };
  return { rows: matching.slice(0, GROUPS_SHOWN), more: matching.length };
}

/** People of a group who can be picked here (Add mode leaves out current members). */
export function pickableIds(group: PickerGroup, exclude: ReadonlySet<string>): string[] {
  return group.memberPersonIds.filter((id) => !exclude.has(id));
}

/** The row's check: none, some ("–") or all of the group selected. */
export function groupCheck(
  group: PickerGroup,
  selected: readonly PickedPerson[],
  exclude: ReadonlySet<string>,
): 'none' | 'some' | 'all' {
  const ids = selected.map((p) => p.personId).filter((id): id is string => !!id);
  return groupSelectionState({ memberPersonIds: pickableIds(group, exclude) }, ids);
}

/**
 * Tap a group row: selects everyone in it who isn't selected (chips appear), or deselects them all
 * when all are selected. With `max` (Assign: 10) a tap that would pass the limit changes nothing
 * and returns `limited`.
 */
export function tapGroup(
  group: PickerGroup,
  selected: readonly PickedPerson[],
  personOf: (personId: string) => PickedPerson,
  opts: { exclude: ReadonlySet<string>; max?: number },
): { selected: PickedPerson[]; limited: boolean } {
  const ids = selected.map((p) => p.personId).filter((id): id is string => !!id);
  const target = { memberPersonIds: pickableIds(group, opts.exclude) };
  // Numbers not known to the server (personId null) never belong to a group: count them as kept.
  const others = selected.length - ids.length;
  const max = opts.max === undefined ? undefined : opts.max - others;
  const result = applyGroup(target, ids, max);
  if (result.limited) return { selected: [...selected], limited: true };
  const keep = selected.filter((p) => !p.personId || result.selected.includes(p.personId));
  const have = new Set(keep.map((p) => p.personId));
  const added = result.selected.filter((id) => !have.has(id)).map(personOf);
  return { selected: [...keep, ...added], limited: false };
}
