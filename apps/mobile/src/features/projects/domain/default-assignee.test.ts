import { buildMemberRows } from '@/features/members/domain/members';

import { defaultAssigneeChoices, defaultAssigneeValue } from './default-assignee';

const labels = {
  none: 'None',
  creator: 'Whoever creates the task',
  you: 'You',
  viewer: 'Viewer',
  notOnApp: 'Not on Karyavali yet',
};
const names: Record<string, string> = { me: 'Karan', amit: 'Amit', vera: 'Vera', dan: 'Dan' };
const nameOf = (id: string) => names[id] ?? 'Someone';
const project = (defaultAssignee: string | null) => ({
  memberIds: ['me', 'amit', 'vera', 'dan'],
  defaultAssignee,
});

describe('KD-41 Default assignee row', () => {
  it('shows None, Whoever creates the task, You or the name', () => {
    expect(defaultAssigneeValue(project(null), 'me', nameOf, labels)).toBe('None');
    expect(defaultAssigneeValue(project('creator'), 'me', nameOf, labels)).toBe(
      'Whoever creates the task',
    );
    expect(defaultAssigneeValue(project('me'), 'me', nameOf, labels)).toBe('You');
    expect(defaultAssigneeValue(project('amit'), 'me', nameOf, labels)).toBe('Amit');
  });

  it('someone who has left reads as None', () => {
    expect(defaultAssigneeValue(project('gone'), 'me', nameOf, labels)).toBe('None');
  });

  it('offers None, Whoever creates the task, then the people in Members order', () => {
    const rows = buildMemberRows(
      [
        { personId: 'dan', role: 'member', state: 'pending' },
        { personId: 'vera', role: 'viewer', state: 'active' },
        { personId: 'amit', role: 'member', state: 'active' },
        { personId: 'me', role: 'owner', state: 'active' },
      ],
      'me',
      nameOf,
    );
    const { general, people } = defaultAssigneeChoices(rows, labels);
    expect(general.map((c) => [c.value, c.label])).toEqual([
      [null, 'None'],
      ['creator', 'Whoever creates the task'],
    ]);
    expect(people.map((c) => [c.value, c.label, c.detail])).toEqual([
      ['me', 'You', null],
      ['amit', 'Amit', null],
      ['vera', 'Vera', 'Viewer'],
      ['dan', 'Dan', 'Not on Karyavali yet'],
    ]);
  });
});
