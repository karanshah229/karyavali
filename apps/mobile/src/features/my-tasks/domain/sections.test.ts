import type { TaskDoc } from '@/data/types';
import { makeTask as makeAnyTask, ts } from '@/features/tasks/__fixtures__/tasks';

import {
  buildMyTasks,
  buildProjectColumns,
  DEFAULT_OPTIONS,
  isWaitingOnOthers,
  matchesMyTasksSearch,
  myTasksEmptyState,
  toSections,
  type MyTasksItem,
} from './sections';

/** Assigned to me, as My Tasks shows no others outside my Personal project (KD-99). */
const makeTask = (patch: Partial<TaskDoc> = {}) => makeAnyTask({ assigneeIds: ['me'], ...patch });

const NOW = new Date(2026, 10, 29, 15, 0).getTime(); // Sun 29 Nov 2026
const day = (d: number, m = 10, h = 12) => ts(new Date(2026, m, d, h).getTime());

const base = {
  pid: 'me',
  projectNames: { home: 'Home setup', work: 'Office move' },
  pinned: new Set<string>(),
  nowMs: NOW,
  options: DEFAULT_OPTIONS,
};

const summary = (items: MyTasksItem[]) =>
  items.map((i) =>
    i.type === 'header'
      ? `# ${i.title} ${i.count}`
      : i.type === 'day'
        ? `~ ${i.label}`
        : i.type === 'completed'
          ? `= ${i.count} ${i.expanded ? 'open' : 'closed'}`
          : i.type === 'waiting'
            ? `w ${i.count} ${i.expanded ? 'open' : 'closed'}`
            : `- ${i.task.id}`,
  );

describe('buildMyTasks', () => {
  const tasks = [
    makeTask({ id: 'late', dueAt: day(27) }),
    makeTask({ id: 'today', dueAt: day(29) }),
    makeTask({ id: 'timedPast', dueAt: day(29, 10, 9), dueHasTime: true }),
    makeTask({ id: 'tomorrow', dueAt: day(30) }),
    makeTask({ id: 'fri', dueAt: day(4, 11) }),
    makeTask({ id: 'jan', dueAt: ts(new Date(2027, 0, 20, 12).getTime()) }),
    makeTask({ id: 'none-low', priority: 'low' }),
    makeTask({ id: 'none-urgent', priority: 'urgent' }),
    makeTask({
      id: 'doneToday',
      statusCategory: 'done',
      completion: { mode: 'any', doneBy: { me: day(29, 10, 10) } },
    }),
    makeTask({ id: 'doneOld', statusCategory: 'done', updatedAt: day(1) }),
  ];

  it('groups by due date with day sub-labels and Completed today', () => {
    expect(summary(buildMyTasks({ ...base, tasks }))).toEqual([
      '# Overdue 2',
      '- late',
      '- timedPast',
      '# Today 1',
      '- today',
      '# Upcoming 3',
      '~ Tomorrow',
      '- tomorrow',
      '~ Fri',
      '- fri',
      '~ January 2027',
      '- jan',
      '# No due date 2',
      '- none-urgent',
      '- none-low',
      '= 1 closed',
    ]);
  });

  it('expands Completed today on request; Show completed lists all done tasks', () => {
    const expanded = summary(buildMyTasks({ ...base, tasks, completedExpanded: true }));
    expect(expanded.slice(-2)).toEqual(['= 1 open', '- doneToday']);
    const all = summary(
      buildMyTasks({ ...base, tasks, options: { ...DEFAULT_OPTIONS, showCompleted: true } }),
    );
    expect(all.slice(-3)).toEqual(['= 2 open', '- doneToday', '- doneOld']);
  });

  it('puts pinned tasks first and only once', () => {
    const out = summary(
      buildMyTasks({ ...base, tasks: tasks.slice(0, 2), pinned: new Set(['home/today']) }),
    );
    expect(out).toEqual(['# Pinned 1', '- today', '# Overdue 1', '- late']);
  });

  it('keeps a just-completed task in place while it lingers', () => {
    const done = makeTask({ id: 'today', dueAt: day(29), statusCategory: 'done' });
    expect(
      summary(buildMyTasks({ ...base, tasks: [done], lingering: new Set(['today']) })),
    ).toEqual(['# Today 1', '- today']);
  });

  it('groups by project, sorted by name', () => {
    const out = summary(
      buildMyTasks({
        ...base,
        tasks: [makeTask({ id: 'w', projectId: 'work' }), makeTask({ id: 'h' })],
        options: { ...DEFAULT_OPTIONS, group: 'project' },
      }),
    );
    expect(out).toEqual(['# Home setup 1', '- h', '# Office move 1', '- w']);
  });

  it('sorts by priority when asked', () => {
    const out = summary(
      buildMyTasks({
        ...base,
        tasks: [
          makeTask({ id: 'a', dueAt: day(27), priority: 'low' }),
          makeTask({ id: 'b', dueAt: day(28), priority: 'high' }),
        ],
        options: { ...DEFAULT_OPTIONS, sort: 'priority' },
      }),
    );
    expect(out).toEqual(['# Overdue 2', '- b', '- a']);
  });

  it('"Created by me" keeps only my tasks', () => {
    const out = summary(
      buildMyTasks({
        ...base,
        tasks: [makeTask({ id: 'mine' }), makeTask({ id: 'theirs', creatorId: 'amit' })],
        options: { ...DEFAULT_OPTIONS, show: 'created' },
      }),
    );
    expect(out).toEqual(['# No due date 1', '- mine']);
  });

  it('"Not created by me" keeps only tasks other people created (KD-76)', () => {
    const options = { ...DEFAULT_OPTIONS, show: 'not_created' } as const;
    const mine = makeTask({ id: 'mine' });
    const theirs = makeTask({ id: 'theirs', creatorId: 'amit' });
    expect(summary(buildMyTasks({ ...base, tasks: [mine, theirs], options }))).toEqual([
      '# No due date 1',
      '- theirs',
    ]);
    const none = buildMyTasks({ ...base, tasks: [mine], options });
    expect(myTasksEmptyState([mine], none, options)).toBe('noneFromOthers');
  });
});

describe('only tasks assigned to me, subtasks inside their parent (KD-99)', () => {
  const show = (tasks: TaskDoc[], patch: Partial<Parameters<typeof buildMyTasks>[0]> = {}) =>
    summary(buildMyTasks({ ...base, tasks, ...patch })).filter((l) => l.startsWith('- '));
  const parent = makeTask({ id: 'parent' });
  const child = makeTask({ id: 'child', parentId: 'parent', ancestorIds: ['parent'] });

  it('leaves out what I created for nobody, except in my Personal project', () => {
    const tasks = [
      makeTask({ id: 'assigned', creatorId: 'amit' }),
      makeTask({ id: 'nobody', assigneeIds: [] }),
      makeTask({ id: 'personal', projectId: 'personal_me', assigneeIds: [] }),
      makeTask({ id: 'given-away', projectId: 'personal_me', assigneeIds: ['amit'] }),
    ];
    expect(show(tasks)).toEqual(['- assigned', '- personal']);
    const created = { options: { ...DEFAULT_OPTIONS, show: 'created' as const } };
    expect(show(tasks, created)).toContain('- nobody');
  });

  it('shows a subtask only when no task above it is in the list', () => {
    expect(show([child, parent])).toEqual(['- parent']);
    expect(show([child])).toEqual(['- child']);
    // Nobody is assigned to the parent: it is not in the list, so the subtask is.
    expect(show([child, makeTask({ id: 'parent', assigneeIds: [] })])).toEqual(['- child']);
    // The same id in another project is another task.
    expect(show([child, makeTask({ id: 'parent', projectId: 'work' })])).toHaveLength(2);
    // Two levels down, with the level between not mine.
    const deep = makeTask({ id: 'deep', parentId: 'mid', ancestorIds: ['parent', 'mid'] });
    expect(show([deep, parent])).toEqual(['- parent']);
  });

  it('follows the parent before the server has added the tasks above it', () => {
    expect(show([{ ...child, ancestorIds: [] }, parent])).toEqual(['- parent']);
  });

  it('keeps an open subtask of a finished task, not a finished one of an open task', () => {
    const today = { mode: 'any' as const, doneBy: { me: day(29, 10, 10) } };
    const done = { statusCategory: 'done' as const, completion: today };
    const open = { completedExpanded: true };
    expect(show([child, { ...parent, ...done }], open)).toEqual(['- child', '- parent']);
    expect(show([{ ...child, ...done }, parent], open)).toEqual(['- parent']);
  });

  it('finds a subtask by searching, also when its parent matches', () => {
    expect(show([child, parent], { searching: true })).toEqual(['- child', '- parent']);
  });

  it('shows every task that waits for my approval', () => {
    const options = { ...DEFAULT_OPTIONS, show: 'to_approve' as const };
    expect(show([child, parent], { options })).toEqual(['- child', '- parent']);
  });
});

describe('archived projects', () => {
  it('drops tasks of archived projects from every section', () => {
    const out = summary(
      buildMyTasks({
        ...base,
        tasks: [makeTask({ id: 'keep' }), makeTask({ id: 'gone', projectId: 'old' })],
        pinned: new Set(['old/gone']),
        archivedProjects: new Set(['old']),
      }),
    );
    expect(out).toEqual(['# No due date 1', '- keep']);
  });
});

describe('toSections', () => {
  it('binds each header to the rows that follow it', () => {
    const items = buildMyTasks({
      ...base,
      tasks: [
        makeTask({ id: 'late', dueAt: day(27) }),
        makeTask({ id: 'up', dueAt: day(30) }),
        makeTask({
          id: 'd',
          statusCategory: 'done',
          completion: { mode: 'any', doneBy: { me: day(29, 10, 10) } },
        }),
      ],
      completedExpanded: true,
    });
    const sections = toSections(items);
    expect(sections.map((s) => [s.header.key, s.data.map((d) => d.key)])).toEqual([
      ['h:overdue', ['t:overdue:home/late']],
      ['h:upcoming', ['d:Tomorrow', 't:upcoming:home/up']],
      ['completed', ['t:completed:home/d']],
    ]);
  });
});

describe('myTasksEmptyState', () => {
  it('first run, all done, none created, or content', () => {
    expect(myTasksEmptyState([], [], DEFAULT_OPTIONS)).toBe('firstRun');
    const done = [makeTask({ statusCategory: 'done' })];
    const items = buildMyTasks({ ...base, tasks: done });
    expect(myTasksEmptyState(done, items, DEFAULT_OPTIONS)).toBe('allDone');
    expect(myTasksEmptyState(done, items, { ...DEFAULT_OPTIONS, show: 'created' })).toBe(
      'noneCreated',
    );
    const open = [makeTask()];
    expect(
      myTasksEmptyState(open, buildMyTasks({ ...base, tasks: open }), DEFAULT_OPTIONS),
    ).toBeNull();
  });
});

describe('F-4a collapsible sections and F-4c search', () => {
  const tasks = [
    makeTask({ id: 'late', dueAt: day(27) }),
    makeTask({ id: 'today', dueAt: day(29) }),
    makeTask({ id: 'none' }),
  ];

  it('folds Overdue and No due date to a header with the count', () => {
    const items = buildMyTasks({ ...base, tasks, collapsed: new Set(['overdue', 'no-date']) });
    expect(summary(items)).toEqual(['# Overdue 1', '# Today 1', '- today', '# No due date 1']);
    const overdue = items[0];
    expect(overdue).toMatchObject({ collapsible: true, expanded: false });
    expect(items[1]).not.toHaveProperty('collapsible');
    const open = buildMyTasks({ ...base, tasks });
    expect(open[0]).toMatchObject({ collapsible: true, expanded: true });
  });

  it('is not empty while only collapsed sections remain', () => {
    const late = [tasks[0]!];
    const items = buildMyTasks({ ...base, tasks: late, collapsed: new Set(['overdue']) });
    expect(myTasksEmptyState(late, items, DEFAULT_OPTIONS)).toBeNull();
  });

  it('says no match when a search finds nothing', () => {
    expect(myTasksEmptyState(tasks, [], DEFAULT_OPTIONS, true)).toBe('noMatch');
    expect(myTasksEmptyState([], [], DEFAULT_OPTIONS, true)).toBe('firstRun');
  });

  it('matches every word in the title or the task id, ignoring case and accents', () => {
    const t = { title: 'Pay café rent' };
    expect(matchesMyTasksSearch(t, 'ME-12', '')).toBe(true);
    expect(matchesMyTasksSearch(t, 'ME-12', 'cafe PAY')).toBe(true);
    expect(matchesMyTasksSearch(t, 'ME-12', 'me-12')).toBe(true);
    expect(matchesMyTasksSearch(t, 'ME-12', 'rent milk')).toBe(false);
    expect(matchesMyTasksSearch(t, null, 'me-12')).toBe(false);
  });
});

describe('Waiting on others (M2, 12.4.2)', () => {
  const both = (patch: Parameters<typeof makeTask>[0]) =>
    makeTask({
      assigneeIds: ['me', 'amit'],
      completion: { mode: 'all', doneBy: {} },
      ...patch,
    });

  it('moves open Everyone tasks with my part done into a collapsed section', () => {
    const tasks = [
      both({ id: 'mine-done', completion: { mode: 'all', doneBy: { me: ts(1) } } }),
      both({ id: 'mine-open' }),
      makeTask({
        id: 'any',
        assigneeIds: ['me', 'amit'],
        completion: { mode: 'any', doneBy: { me: ts(1) } },
      }),
    ];
    expect(isWaitingOnOthers(tasks[0]!, 'me')).toBe(true);
    expect(isWaitingOnOthers(tasks[1]!, 'me')).toBe(false);
    expect(isWaitingOnOthers(tasks[2]!, 'me')).toBe(false);
    const items = buildMyTasks({
      tasks,
      pid: 'me',
      projectNames: {},
      pinned: new Set(),
      nowMs: NOW,
      options: DEFAULT_OPTIONS,
    });
    expect(summary(items)).toContain('w 1 closed');
    expect(summary(items)).not.toContain('- mine-done');
    const open = buildMyTasks({
      tasks,
      pid: 'me',
      projectNames: {},
      pinned: new Set(),
      nowMs: NOW,
      options: DEFAULT_OPTIONS,
      waitingExpanded: true,
    });
    expect(summary(open)).toContain('- mine-done');
  });

  it('marks task-only projects in By project headers', () => {
    const items = buildMyTasks({
      tasks: [makeTask({ id: 'x', projectId: 'other' })],
      pid: 'me',
      projectNames: { other: 'Shop' },
      pinned: new Set(),
      nowMs: NOW,
      options: { ...DEFAULT_OPTIONS, group: 'project' },
      taskOnlyProjects: new Set(['other']),
    });
    expect(items[0]).toMatchObject({ type: 'header', title: 'Shop', taskOnly: true });
  });
});

it('a task that waits for someone else to approve is under Waiting on others (KD-94)', () => {
  const tasks = [makeTask({ id: 'mine' }), makeTask({ id: 'waits' })];
  const items = buildMyTasks({
    ...base,
    tasks,
    waitsForApprover: (t) => t.id === 'waits',
    waitingExpanded: true,
  });
  const lines = summary(items);
  expect(lines.indexOf('- waits')).toBeGreaterThan(lines.indexOf('w 1 open'));
  expect(lines.indexOf('- mine')).toBeLessThan(lines.indexOf('w 1 open'));
});

it('finished by all and mine to approve is not "waiting on others" (KD-91)', () => {
  const all = makeTask({
    id: 'all',
    assigneeIds: ['me', 'amit'],
    completion: { mode: 'all', doneBy: { me: ts(1), amit: ts(1) } },
  });
  expect(isWaitingOnOthers(all, 'me')).toBe(false);
  const options = { ...DEFAULT_OPTIONS, show: 'to_approve' } as const;
  expect(summary(buildMyTasks({ ...base, tasks: [all], options }))).toEqual([
    '# No due date 1',
    '- all',
  ]);
  expect(myTasksEmptyState([], [], options)).toBe('noneToApprove');
});

describe('buildProjectColumns (KD-68)', () => {
  const input = {
    ...base,
    projectNames: {
      personal_me: 'Personal',
      zoo: 'Zoo',
      art: 'art class',
      personal_ravi: 'Personal',
    },
  };
  const board = (extra: Partial<Parameters<typeof buildProjectColumns>[0]>) =>
    buildProjectColumns({ ...input, tasks: [], ...extra }).map(
      (c) => `${c.projectId}: ${c.tasks.map((t) => t.id).join(' ')}`,
    );
  const inProject = (projectId: string, patch: Partial<TaskDoc> = {}) =>
    makeTask({ id: `t-${projectId}`, projectId, ...patch });

  it('has a column per project with a task: my Personal first, then A to Z', () => {
    const tasks = ['zoo', 'unknown', 'personal_ravi', 'art', 'personal_me'].map((id) =>
      inProject(id),
    );
    expect(board({ tasks }).map((c) => c.split(':')[0])).toEqual([
      'personal_me',
      'art',
      'personal_ravi',
      'zoo',
      'unknown',
    ]);
  });

  it('leaves out archived projects, and projects whose tasks the filter hides', () => {
    const tasks = [inProject('art'), inProject('zoo'), inProject('personal_me')];
    expect(
      board({
        tasks,
        archivedProjects: new Set(['zoo']),
        options: { ...DEFAULT_OPTIONS, projectIds: ['art', 'zoo'] },
      }),
    ).toEqual(['art: t-art']);
  });

  it('orders a column: pinned, by the sort, waiting on others, completed with "All"', () => {
    const at = (id: string, patch: Partial<TaskDoc> = {}) => inProject('art', { id, ...patch });
    const tasks = [
      at('done-old', { statusCategory: 'done', updatedAt: day(1) }),
      at('done-new', { statusCategory: 'done', updatedAt: day(28) }),
      at('waits', {
        dueAt: day(1),
        assigneeIds: ['me', 'amit'],
        completion: { mode: 'all', doneBy: { me: day(2) } },
      }),
      at('later', { dueAt: day(30), priority: 'urgent' }),
      at('soon', { dueAt: day(29) }),
      at('none'),
      at('pinned'),
    ];
    const pinned = new Set(['art/pinned']);
    expect(board({ tasks, pinned })).toEqual(['art: pinned soon later none waits']);
    expect(
      board({
        tasks,
        pinned,
        options: { ...DEFAULT_OPTIONS, sort: 'priority', showCompleted: true },
      }),
    ).toEqual(['art: pinned later soon none waits done-new done-old']);
  });

  it('shows the tasks of the List: mine only, subtasks inside their parent (KD-99)', () => {
    const tasks = [
      inProject('art', { id: 'parent' }),
      inProject('art', { id: 'child', parentId: 'parent', ancestorIds: ['parent'] }),
      inProject('zoo', { id: 'lone', parentId: 'elsewhere', ancestorIds: ['elsewhere'] }),
      inProject('zoo', { id: 'unassigned', assigneeIds: [] }),
      inProject('personal_me', { id: 'own', assigneeIds: [] }),
    ];
    const inList = (extra: object) =>
      buildMyTasks({ ...input, tasks, ...extra })
        .flatMap((i) => (i.type === 'task' ? [i.task.id] : []))
        .sort();
    const inBoard = (extra: object) =>
      buildProjectColumns({ ...input, tasks, ...extra })
        .flatMap((c) => c.tasks.map((t) => t.id))
        .sort();
    expect(inBoard({})).toEqual(['lone', 'own', 'parent']);
    expect(inBoard({})).toEqual(inList({}));
    expect(inBoard({ searching: true })).toEqual(inList({ searching: true }));
    expect(inBoard({ searching: true })).toContain('child');
  });
});
