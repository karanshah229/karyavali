import { addPeopleToGroup, createGroup } from '@/data/groups';
import type { PickedPerson } from '@/features/members/domain/picker';

/**
 * Turns picked people into group writes (12A.17). Known people are written at once; numbers not
 * on Karyavali yet get a dormant person first (`resolvePeople`, needs a connection) and are added
 * when that succeeds. `resolve` is injected so tests stay off the network.
 */
export type Resolve = (people: readonly PickedPerson[]) => Promise<{ personId: string }[]>;

function split(selected: readonly PickedPerson[]) {
  const known = selected.map((p) => p.personId).filter((id): id is string => !!id);
  const unknown = selected.filter((p) => !p.personId);
  return { known: [...new Set(known)], unknown };
}

/** T10 Group mode "Create". Returns the new group's id. */
export function createGroupFromPicked(
  name: string,
  selected: readonly PickedPerson[],
  resolve: Resolve,
  onResolveFailed?: (count: number) => void,
): string {
  const { known, unknown } = split(selected);
  const id = createGroup(name, known);
  if (unknown.length)
    void resolve(unknown)
      .then((r) => {
        if (r.length)
          addPeopleToGroup(
            { id, memberPersonIds: known },
            r.map((x) => x.personId),
          );
      })
      .catch(() => onResolveFailed?.(unknown.length));
  return id;
}

/** T10 Group mode "Add" from P10. */
export function addPickedToGroup(
  group: { id: string; memberPersonIds: string[] },
  selected: readonly PickedPerson[],
  resolve: Resolve,
  onResolveFailed?: (count: number) => void,
): void {
  const { known, unknown } = split(selected);
  if (known.length) addPeopleToGroup(group, known);
  const after = [...group.memberPersonIds, ...known];
  if (unknown.length)
    void resolve(unknown)
      .then((r) => {
        if (r.length)
          addPeopleToGroup(
            { id: group.id, memberPersonIds: after },
            r.map((x) => x.personId),
          );
      })
      .catch(() => onResolveFailed?.(unknown.length));
}
