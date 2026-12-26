import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import {
  buildSearchIndex,
  highlightParts,
  searchIndex,
  sortSearchTasks,
  tasksInScope,
  words,
} from './search-index';
import { pushRecent, MAX_RECENT, type RecentEntry } from '../stores/recent-searches';

const home = makeProject();
const work = makeProject({ id: 'work', name: 'Office move', key: 'OFF', tags: {} });
const tasks = [
  makeTask({ id: 'a', number: 12, title: 'Buy router', tagIds: ['t1'], updatedAt: ts(1) }),
  makeTask({
    id: 'b',
    number: 13,
    title: 'Call electrician',
    description: 'Ask about the **router** socket',
    updatedAt: ts(2),
  }),
  makeTask({ id: 'c', number: 14, title: 'Café visit', statusCategory: 'done', columnId: 'done' }),
  makeTask({ id: 'd', number: 15, title: 'Old box', archived: true }),
  makeTask({ id: 'e', projectId: 'work', number: 1, title: 'Pack desk' }),
  makeTask({ id: 'f', number: null, title: 'Offline task' }),
  makeTask({ id: 'g', number: 16, title: 'Gone', deletedAt: ts(5) }),
];
const index = buildSearchIndex([home, work], tasks);
const ids = (q: string, scope?: Parameters<typeof searchIndex>[2]) =>
  searchIndex(index, q, scope).tasks.map((r) => r.task.id);

describe('words', () => {
  it('folds case and accents and splits on punctuation', () => {
    expect(words('Café-Visit, NOW!')).toEqual(['cafe', 'visit', 'now']);
  });
});

describe('searchIndex', () => {
  it('returns nothing for an empty query', () => {
    expect(searchIndex(index, '   ')).toEqual({ jump: null, projects: [], tasks: [], terms: [] });
  });

  it('matches title words by prefix, title matches first, then most recent', () => {
    expect(ids('rout')).toEqual(['a', 'b']);
    expect(ids('ele')).toEqual(['b']);
  });

  it('requires every word to match (AND)', () => {
    expect(ids('buy rou')).toEqual(['a']);
    expect(ids('buy desk')).toEqual([]);
  });

  it('searches notes, tags, IDs and project names', () => {
    expect(ids('socket')).toEqual(['b']);
    expect(ids('errands')).toEqual(['a']);
    expect(ids('office')).toEqual(['e']);
    expect(ids('home-13')).toEqual([]); // exact ID goes to the jump row instead
  });

  it('is accent-insensitive and scoped (Not done by default)', () => {
    expect(ids('cafe')).toEqual([]);
    expect(ids('cafe', 'done')).toEqual(['c']);
    expect(ids('cafe', 'all')).toEqual(['c']);
    expect(ids('box', 'archived')).toEqual(['d']);
    expect(ids('box')).toEqual([]);
  });

  it('hides tasks of archived projects except in All and Archived', () => {
    const trip = makeProject({
      id: 'trip',
      name: 'Goa trip',
      key: 'GOA',
      archived: true,
      tags: {},
    });
    const idx = buildSearchIndex(
      [home, trip],
      [
        makeTask({ id: 'x', projectId: 'trip', number: 3, title: 'Book hotel' }),
        makeTask({ id: 'y', number: 30, title: 'Book plumber' }),
      ],
    );
    const found = (scope: Parameters<typeof searchIndex>[2]) =>
      searchIndex(idx, 'book', scope).tasks.map((r) => r.task.id);
    expect(found('notDone')).toEqual(['y']);
    expect(found('done')).toEqual([]);
    expect(found('archived')).toEqual(['x']);
    expect(found('all').sort()).toEqual(['x', 'y']);
  });

  it('never returns deleted tasks', () => {
    expect(ids('gone', 'all')).toEqual([]);
  });

  it('jumps to an exact short ID', () => {
    const r = searchIndex(index, 'home-13');
    expect(r.jump).toEqual({ task: tasks[1], shortId: 'HOME-13' });
    expect(searchIndex(index, 'HOME-99').jump).toBeNull();
  });

  it('finds tasks without a number by title', () => {
    expect(ids('offline')).toEqual(['f']);
  });

  it('matches projects by name', () => {
    expect(searchIndex(index, 'off').projects.map((p) => p.id)).toEqual(['work']);
    expect(searchIndex(index, 'home').projects.map((p) => p.id)).toEqual(['home']);
  });

  it('hides archived projects outside All/Archived', () => {
    const archived = buildSearchIndex([makeProject({ archived: true })], []);
    expect(searchIndex(archived, 'home').projects).toEqual([]);
    expect(searchIndex(archived, 'home', 'archived').projects).toHaveLength(1);
  });
});

describe('highlightParts', () => {
  it('bolds the matching prefix of each word', () => {
    expect(highlightParts('Buy router now', ['rou'])).toEqual([
      { text: 'Buy ', match: false },
      { text: 'rou', match: true },
      { text: 'ter now', match: false },
    ]);
  });
  it('handles accents and leading punctuation', () => {
    expect(highlightParts('"Café" day', ['caf'])).toEqual([
      { text: '"', match: false },
      { text: 'Caf', match: true },
      { text: 'é" day', match: false },
    ]);
  });
  it('returns the title as is without terms', () => {
    expect(highlightParts('x y', [])).toEqual([{ text: 'x y', match: false }]);
  });
});

describe('pushRecent', () => {
  it('puts the newest first, dedupes case-insensitively and caps at 8', () => {
    let list: RecentEntry[] = [];
    for (let i = 0; i < 10; i++) list = pushRecent(list, { kind: 'query', text: `q${i}` });
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]).toEqual({ kind: 'query', text: 'q9' });
    list = pushRecent(list, { kind: 'query', text: 'Q5' });
    expect(list[0]).toEqual({ kind: 'query', text: 'Q5' });
    expect(list.filter((e) => e.kind === 'query' && e.text.toLowerCase() === 'q5')).toHaveLength(1);
    const task = { kind: 'task', projectId: 'p', taskId: 't', title: 'T' } as const;
    list = pushRecent(pushRecent(list, task), { ...task, title: 'Renamed' });
    expect(list.filter((e) => e.kind === 'task')).toHaveLength(1);
  });
});

describe('sortSearchTasks (F-6)', () => {
  const r = (id: string, updated: number, due: number | null) => ({
    task: makeTask({
      id,
      updatedAt: ts(updated),
      dueAt: due == null ? null : ts(due * 86_400_000),
    }),
  });
  const list = [r('a', 1, null), r('b', 3, 20), r('c', 2, 10)];
  const ids = (xs: { task: { id: string } }[]) => xs.map((x) => x.task.id);

  it('keeps relevance order, or sorts by recently updated or due date (no date last)', () => {
    expect(ids(sortSearchTasks(list, 'relevance'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortSearchTasks(list, 'updated'))).toEqual(['b', 'c', 'a']);
    expect(ids(sortSearchTasks(list, 'due'))).toEqual(['c', 'b', 'a']);
  });
});

describe('Project and Assignee filter (KD-90)', () => {
  const list = [
    makeTask({ id: 'h', number: 1, title: 'Move desk', assigneeIds: ['amit'] }),
    makeTask({ id: 'w', number: 2, projectId: 'work', title: 'Move plants', assigneeIds: ['me'] }),
    makeTask({ id: 'x', number: 3, projectId: 'work', title: 'Move', statusCategory: 'done' }),
  ];
  const i = buildSearchIndex([home, work], list);
  const find = (projectIds: string[], personIds: string[], q = 'move') => {
    const r = searchIndex(i, q, 'notDone', { projectIds, personIds });
    return { tasks: r.tasks.map((t) => t.task.id), projects: r.projects.map((p) => p.id) };
  };

  it('keeps picked projects in both sections', () => {
    expect(find([], [])).toEqual({ tasks: ['h', 'w'], projects: ['work'] });
    expect(find(['work'], [])).toEqual({ tasks: ['w'], projects: ['work'] });
    expect(find(['home'], [])).toEqual({ tasks: ['h'], projects: [] });
  });

  it('keeps tasks assigned to a picked person, and no projects', () => {
    expect(find([], ['amit', 'me'])).toEqual({ tasks: ['h', 'w'], projects: [] });
    expect(find(['work'], ['amit'])).toEqual({ tasks: [], projects: [] });
  });

  it('still goes to an exact ID', () => {
    const r = searchIndex(i, 'home-1', 'notDone', { projectIds: ['work'], personIds: [] });
    expect(r.jump?.task.id).toBe('h');
  });

  it('offers the tasks that Show lets through', () => {
    expect(tasksInScope(i, 'notDone').map((t) => t.id)).toEqual(['h', 'w']);
    expect(tasksInScope(i, 'done').map((t) => t.id)).toEqual(['x']);
  });
});
