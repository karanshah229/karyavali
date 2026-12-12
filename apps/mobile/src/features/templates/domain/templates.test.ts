import { builtInTemplate } from '@karyavali/shared';

import {
  andList,
  applyTemplateLook,
  builtInEntries,
  includesLines,
  openTasksDetail,
  savedTemplateSubtitle,
  starterTaskDetail,
  templateFootnote,
} from './templates';

const trip = builtInTemplate('trip')!;
const home = builtInTemplate('home')!;

describe('templateFootnote (J2 with a template)', () => {
  it('lists statuses, tags, fields and starter tasks', () => {
    expect(templateFootnote(trip, true)).toBe(
      'Starts with Ideas, Planning and Booked, 4 tags, 2 fields and 5 starter tasks.',
    );
  });

  it('leaves out parts at zero and starter tasks that will not be added', () => {
    expect(templateFootnote(home, true)).toBe(
      'Starts with To do, In progress and Done and 4 tags.',
    );
    expect(templateFootnote(trip, false)).toBe(
      'Starts with Ideas, Planning and Booked, 4 tags and 2 fields.',
    );
  });
});

describe('applyTemplateLook', () => {
  const base = {
    name: '',
    color: 'brand',
    colorTouched: false,
    avatar: null,
    avatarTouched: false,
  };

  it('fills an empty name and takes the icon and colour', () => {
    expect(applyTemplateLook(base, trip)).toEqual({ name: 'Trip', color: 'blue', avatar: '✈️' });
  });

  it('keeps a typed name and what the person changed', () => {
    expect(
      applyTemplateLook(
        { name: 'Goa', color: 'red', colorTouched: true, avatar: '🌴', avatarTouched: true },
        trip,
      ),
    ).toEqual({ name: 'Goa', color: 'red', avatar: '🌴' });
  });
});

describe('J22 / J23 / J24 lines', () => {
  it('builds the built-in entries in order', () => {
    expect(builtInEntries().map((e) => e.id)).toEqual(['home', 'trip', 'event', 'software']);
  });

  it('saved template subtitle', () => {
    expect(savedTemplateSubtitle(trip)).toBe('3 statuses · 5 tasks');
  });

  it('starter task detail counts subtasks and checklist', () => {
    const packing = trip.starterTasks.find((s) => s.checklist.length)!;
    expect(starterTaskDetail(packing)).toBe('0 of 3');
    expect(starterTaskDetail({ ...packing, checklist: [], subtasks: [packing, packing] })).toBe(
      '2 subtasks',
    );
    expect(starterTaskDetail({ ...packing, checklist: [] })).toBeNull();
  });

  it('includes lines leave out zeros', () => {
    expect(includesLines({ statusNames: ['To do', 'Done'], tags: 1, fields: 0, rules: 2 })).toEqual(
      ['Statuses: To do, Done', '1 tag', '2 rules'],
    );
  });

  it('open tasks detail adds the 50 limit', () => {
    expect(openTasksDetail(3)).not.toContain('50');
    expect(openTasksDetail(51)).toContain('Only the first 50 are saved.');
  });

  it('andList', () => {
    expect(andList([])).toBe('');
    expect(andList(['a'])).toBe('a');
    expect(andList(['a', 'b', 'c'])).toBe('a, b and c');
  });
});
