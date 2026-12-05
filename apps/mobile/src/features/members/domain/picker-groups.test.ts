import {
  groupCheck,
  pickableIds,
  tapGroup,
  visibleGroups,
  type PickerGroup,
} from './picker-groups';

import type { PickedPerson } from './picker';

const person = (id: string): PickedPerson => ({
  key: id,
  personId: id,
  phoneE164: null,
  name: id,
  avatarUrl: null,
  dormant: false,
  state: 'active',
});
const family: PickerGroup = { id: 'g1', name: 'Family', memberPersonIds: ['a', 'b', 'c'] };
const NONE: ReadonlySet<string> = new Set();

describe('T10 Groups section', () => {
  it('shows three groups then "Show all", filters by name when searching', () => {
    const groups = ['Family', 'Flatmates', 'Office', 'Cricket'].map((name, i) => ({
      id: `g${i}`,
      name,
      memberPersonIds: [],
    }));
    expect(visibleGroups(groups, '', false)).toEqual({ rows: groups.slice(0, 3), more: 4 });
    expect(visibleGroups(groups, '', true)).toEqual({ rows: groups, more: 0 });
    expect(visibleGroups(groups, 'fla', false).rows.map((g) => g.name)).toEqual(['Flatmates']);
  });

  it('checks none, some or all (Add mode leaves out members)', () => {
    expect(groupCheck(family, [], NONE)).toBe('none');
    expect(groupCheck(family, [person('a')], NONE)).toBe('some');
    expect(groupCheck(family, ['a', 'b', 'c'].map(person), NONE)).toBe('all');
    expect(groupCheck(family, ['a', 'b'].map(person), new Set(['c']))).toBe('all');
    expect(pickableIds(family, new Set(['b']))).toEqual(['a', 'c']);
  });

  it('adds everyone not selected, or removes all when all are selected', () => {
    const added = tapGroup(family, [person('x'), person('a')], person, { exclude: NONE });
    expect(added.selected.map((p) => p.key)).toEqual(['x', 'a', 'b', 'c']);
    const removed = tapGroup(family, added.selected, person, { exclude: NONE });
    expect(removed.selected.map((p) => p.key)).toEqual(['x']);
  });

  it('changes nothing when the assignee limit would pass', () => {
    const selected = ['1', '2', '3', '4', '5', '6', '7', '8'].map(person);
    const r = tapGroup(family, selected, person, { exclude: NONE, max: 10 });
    expect(r).toEqual({ selected, limited: true });
    // Numbers not on Karyavali yet count towards the limit too.
    const withNumber = [...selected.slice(0, 6), { ...person('+911'), personId: null }];
    expect(tapGroup(family, withNumber, person, { exclude: NONE, max: 10 }).limited).toBe(false);
    expect(
      tapGroup(family, [...withNumber, person('9')], person, { exclude: NONE, max: 10 }).limited,
    ).toBe(true);
  });
});
