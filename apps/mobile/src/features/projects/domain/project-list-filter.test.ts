import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import {
  countProjectListFilters,
  DEFAULT_PROJECT_LIST,
  matchesProjectList,
  projectListActive,
  projectListDiffersFromDefault,
  projectListSummary,
  projectListToQuery,
  projectTaskFacts,
  queryToProjectList,
  sortProjectList,
  type ProjectListOptions,
} from './project-list-filter';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 12, 10).getTime();
const opts = (patch: Partial<ProjectListOptions> = {}) => ({ ...DEFAULT_PROJECT_LIST, ...patch });

const personal = makeProject({
  id: 'personal',
  name: 'Personal',
  personal: true,
  updatedAt: ts(1),
});
const cafe = makeProject({
  id: 'cafe',
  name: 'Café plans',
  memberIds: ['me', 'amit'],
  updatedAt: ts(3),
});
const office = makeProject({ id: 'office', name: 'Office move', updatedAt: ts(2) });
const projects = [personal, cafe, office];

const tasks = [
  makeTask({ id: 'a', projectId: 'cafe', dueAt: ts(NOW - 2 * DAY) }),
  makeTask({ id: 'b', projectId: 'office', dueAt: ts(NOW + 3 * DAY), assigneeIds: ['me'] }),
  makeTask({ id: 'c', projectId: 'personal', dueAt: ts(NOW - 5 * DAY), statusCategory: 'done' }),
  makeTask({ id: 'd', projectId: 'personal', dueAt: ts(NOW), archived: true }),
];
const facts = projectTaskFacts(tasks, 'me', NOW);
const shown = (o: ProjectListOptions, search = '') =>
  projects.filter((p) => matchesProjectList(p, o, search, facts)).map((p) => p.id);

describe('Projects list filters (F-5k)', () => {
  it('searches names, case- and accent-insensitive', () => {
    expect(shown(opts(), 'cafe')).toEqual(['cafe']);
    expect(shown(opts(), '  MOVE ')).toEqual(['office']);
    expect(shown(opts(), '')).toEqual(['personal', 'cafe', 'office']);
  });

  it('a project I only have tasks in counts as Shared (KD-79)', () => {
    const only = (kinds: ProjectListOptions['kinds']) =>
      projects
        .filter((p) => matchesProjectList(p, opts({ kinds }), '', facts, new Set(['office'])))
        .map((p) => p.id);
    expect(only(['shared'])).toEqual(['cafe', 'office']);
    expect(only(['solo'])).toEqual(['personal']);
  });

  it('filters by members: Shared (2+) and Only me (incl. Personal)', () => {
    expect(shown(opts({ kinds: ['shared'] }))).toEqual(['cafe']);
    expect(shown(opts({ kinds: ['solo'] }))).toEqual(['personal', 'office']);
    expect(shown(opts({ kinds: ['shared', 'solo'] }))).toHaveLength(3);
  });

  it('filters by open tasks: overdue, due this week, for me (done and archived ignored)', () => {
    expect(shown(opts({ due: ['overdue'] }))).toEqual(['cafe']);
    expect(shown(opts({ due: ['this_week'] }))).toEqual(['office']);
    expect(shown(opts({ due: ['overdue', 'this_week'] }))).toEqual(['cafe', 'office']);
    expect(shown(opts({ due: ['today'] }))).toEqual([]);
    expect(shown(opts({ mine: true }))).toEqual(['office']);
    expect(shown(opts({ mine: true, kinds: ['shared'] }))).toEqual([]);
  });

  it('sorts: default keeps order, Name A–Z, Recently updated', () => {
    const ids = (s: ProjectListOptions['sort']) => sortProjectList(projects, s).map((p) => p.id);
    expect(ids('default')).toEqual(['personal', 'cafe', 'office']);
    expect(ids('name')).toEqual(['cafe', 'office', 'personal']);
    expect(ids('updated')).toEqual(['cafe', 'office', 'personal']);
  });

  it('round-trips the stored query and finds the active saved view', () => {
    const o = opts({ kinds: ['solo'], due: ['this_week', 'overdue'], mine: true, sort: 'name' });
    const q = projectListToQuery(o);
    expect(q).toEqual({
      projectKinds: ['solo'],
      due: ['overdue', 'this_week'],
      mine: true,
      sort: 'name',
    });
    expect(queryToProjectList(q)).toEqual({ ...o, due: ['overdue', 'this_week'] });
    expect(projectListToQuery(DEFAULT_PROJECT_LIST)).toEqual({});
    expect(projectListActive(q, o)).toBe(true);
    expect(projectListActive({ sort: 'name' }, o)).toBe(false);
    // Unknown values from a newer app are ignored.
    expect(queryToProjectList({ sort: 'zzz', due: ['no_date'] })).toEqual(DEFAULT_PROJECT_LIST);
  });

  it('counts filters, knows the default and names a view', () => {
    expect(countProjectListFilters(opts({ kinds: ['shared'], mine: true, sort: 'name' }))).toBe(2);
    expect(projectListDiffersFromDefault(opts({ sort: 'updated' }))).toBe(true);
    expect(projectListDiffersFromDefault(DEFAULT_PROJECT_LIST)).toBe(false);
    expect(projectListSummary(opts({ kinds: ['shared'], due: ['overdue'], sort: 'name' }))).toBe(
      'Shared · Has overdue tasks · Sorted by Name',
    );
    expect(projectListSummary(DEFAULT_PROJECT_LIST)).toBe('My view');
  });
});
