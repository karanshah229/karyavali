import {
  assignedPeople,
  countPicks,
  involvedPeople,
  matchesPicks,
  NO_PICKS,
  pickChoices,
  searchByName,
  togglePick,
} from './project-people';
import { makeTask } from '../__fixtures__/tasks';

const task = makeTask({ projectId: 'home', creatorId: 'ravi', assigneeIds: ['me', 'amit'] });
const match = (picks: Partial<typeof NO_PICKS>, peopleOf = involvedPeople) =>
  matchesPicks(task, { ...NO_PICKS, ...picks }, peopleOf);

describe('Project and People filter (KD-90)', () => {
  it('lets everything through without picks', () => {
    expect(match({})).toBe(true);
    expect(countPicks(NO_PICKS)).toBe(0);
  });

  it('reads picks of one section as "any of these", sections as "and"', () => {
    expect(match({ projectIds: ['work', 'home'] })).toBe(true);
    expect(match({ projectIds: ['work'] })).toBe(false);
    expect(match({ personIds: ['zoe', 'amit'] })).toBe(true);
    expect(match({ projectIds: ['home'], personIds: ['zoe'] })).toBe(false);
    expect(match({ projectIds: ['work'], personIds: ['amit'] })).toBe(false);
    expect(countPicks({ projectIds: ['a', 'b'], personIds: ['c'] })).toBe(2);
  });

  it('counts the creator in My Tasks, only assignees in Search', () => {
    expect(match({ personIds: ['ravi'] }, involvedPeople)).toBe(true);
    expect(match({ personIds: ['ravi'] }, assignedPeople)).toBe(false);
  });

  it('offers what the tasks have, and what is picked', () => {
    const picks = { projectIds: ['gone'], personIds: ['left'] };
    expect(pickChoices([task, task], picks, assignedPeople)).toEqual({
      projectIds: ['gone', 'home'],
      personIds: ['left', 'me', 'amit'],
    });
  });

  it('finds names whatever the case and accents, and toggles', () => {
    const list = [{ name: 'Café' }, { name: 'Home' }];
    expect(searchByName(list, ' CAFE ')).toEqual([{ name: 'Café' }]);
    expect(searchByName(list, '')).toEqual(list);
    expect(togglePick(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePick(['a', 'b'], 'a')).toEqual(['b']);
  });
});
