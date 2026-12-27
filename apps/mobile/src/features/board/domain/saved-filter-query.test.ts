import { buildSavedFilter, ContractError } from '@karyavali/shared';

import { DEFAULT_FILTERS, type BoardFilters } from '@/data/board';

import {
  boardDiffersFromDefault,
  boardSummary,
  boardToQuery,
  DEFAULT_MY_TASKS,
  myTasksSummary,
  myTasksToQuery,
  nameError,
  queryToBoard,
  queryToMyTasks,
  sameQuery,
  savedBoardActive,
} from './saved-filter-query';

const ctx = {
  me: 'me',
  tagName: (id: string) => (id === 't1' ? 'Kitchen' : null),
  personName: (id: string) => (id === 'amit' ? 'Amit' : 'Someone'),
};

describe('board <-> saved query', () => {
  it('leaves defaults out', () => {
    expect(boardToQuery(DEFAULT_FILTERS)).toEqual({});
    expect(boardDiffersFromDefault(DEFAULT_FILTERS)).toBe(false);
  });

  it('round-trips every field', () => {
    const f: BoardFilters = {
      sort: 'dueAt',
      direction: 'desc',
      group: 'priority',
      categories: ['open', 'in_progress'],
      priorities: ['high', 'none'],
      due: 'week',
      tagIds: ['t1'],
      quick: ['overdue'],
      assigneeIds: ['me'],
    };
    const q = boardToQuery(f);
    expect(q).toEqual({
      sort: 'dueAt:desc',
      group: 'priority',
      statusTypes: ['open', 'in_progress'],
      priorities: ['high', 'none'],
      due: ['this_week'],
      tagIds: ['t1'],
      assigneeIds: ['me'],
      quick: ['overdue'],
    });
    expect(queryToBoard(q)).toEqual(f);
    expect(boardDiffersFromDefault(f)).toBe(true);
  });

  it('falls back to defaults on unknown values', () => {
    expect(queryToBoard({ sort: 'bogus:up', group: 'x', quick: ['nope' as never] })).toEqual(
      DEFAULT_FILTERS,
    );
  });

  it('maps saved filters with the former quick chips onto the sections (F-5h)', () => {
    const legacy = { quick: ['dueSoon', 'high'] as ('dueSoon' | 'high')[], assigneeIds: ['me'] };
    const f = queryToBoard(legacy);
    expect(f).toMatchObject({
      due: 'soon',
      priorities: ['urgent', 'high'],
      assigneeIds: ['me'],
      quick: [],
    });
    expect(queryToBoard({ quick: ['overdue'] })).toMatchObject({ due: 'overdue', quick: [] });
    // High narrows a Priority choice; Due soon stays a chip when Due already says otherwise.
    expect(
      queryToBoard({ priorities: ['high', 'low'], due: ['today'], quick: ['high', 'dueSoon'] }),
    ).toMatchObject({ priorities: ['high'], due: 'today', quick: ['dueSoon'] });
    // Due soon is stored as the former chip; applying the saved filter selects it.
    expect(boardToQuery(f)).toEqual({
      priorities: ['urgent', 'high'],
      assigneeIds: ['me'],
      quick: ['dueSoon'],
    });
    expect(savedBoardActive(legacy, boardToQuery(f))).toBe(true);
    expect(savedBoardActive(legacy, {})).toBe(false);
  });

  it('compares queries regardless of order', () => {
    expect(sameQuery({ priorities: ['high', 'low'] }, { priorities: ['low', 'high'] })).toBe(true);
    expect(sameQuery({ priorities: ['high'] }, { priorities: ['high'], tagIds: ['t'] })).toBe(
      false,
    );
    expect(sameQuery({ tagIds: [] }, {})).toBe(true);
  });

  it('summarises for the default name', () => {
    expect(
      boardSummary({ ...DEFAULT_FILTERS, priorities: ['high'], assigneeIds: ['me'] }, ctx),
    ).toBe('High priority · Mine');
    expect(
      boardSummary(
        { ...DEFAULT_FILTERS, quick: ['overdue'], tagIds: ['t1'], assigneeIds: ['amit'] },
        ctx,
      ),
    ).toBe('Overdue · Amit · Kitchen');
    expect(boardSummary(DEFAULT_FILTERS, ctx)).toBe('My filter');
    expect(boardSummary({ ...DEFAULT_FILTERS, tagIds: Array(30).fill('t1') }, ctx).length).toBe(60);
  });
});

describe('My Tasks <-> saved query', () => {
  it('round-trips the view', () => {
    expect(myTasksToQuery(DEFAULT_MY_TASKS, 'me')).toEqual({});
    const o = {
      ...DEFAULT_MY_TASKS,
      show: 'created',
      group: 'project',
      sort: 'priority',
      showCompleted: true,
    } as const;
    const q = myTasksToQuery(o, 'me');
    expect(q).toEqual({
      sort: 'priority',
      creatorIds: ['me'],
      groupBy: 'project',
      showCompleted: true,
    });
    expect(queryToMyTasks(q)).toEqual(o);
    expect(queryToMyTasks({})).toEqual(DEFAULT_MY_TASKS);
  });

  it('keeps "Not created by me" (KD-76)', () => {
    const o = { ...DEFAULT_MY_TASKS, show: 'not_created' } as const;
    expect(myTasksToQuery(o, 'me')).toEqual({ mine: true });
    expect(queryToMyTasks({ mine: true })).toEqual(o);
    expect(myTasksSummary(o, { notCreated: 'Not created by me' })).toBe('Not created by me');
  });

  it('keeps picked projects and people (KD-90)', () => {
    const o = { ...DEFAULT_MY_TASKS, projectIds: ['p1', 'p2'], personIds: ['amit'] };
    const q = myTasksToQuery(o, 'me');
    expect(q).toEqual({ projectIds: ['p1', 'p2'], assigneeIds: ['amit'] });
    expect(queryToMyTasks(q)).toEqual(o);
    // What is stored comes back whole, and still reads as the filter on screen.
    const stored = buildSavedFilter({ name: 'x', scope: 'my_tasks', query: q, existing: [] }).query;
    expect(sameQuery(stored, q)).toBe(true);
    // One saved before KD-90 has neither.
    expect(queryToMyTasks({ creatorIds: ['me'] })).toEqual({
      ...DEFAULT_MY_TASKS,
      show: 'created',
    });
    const names = {
      project: (id: string) => (id === 'p1' ? 'Home' : null),
      person: () => 'Amit',
    };
    expect(myTasksSummary(o, {}, names)).toBe('Home · Amit');
  });

  it('summarises the view', () => {
    const labels = {
      created: 'Created by me',
      byProject: 'By project',
      priority: 'Priority',
      showCompleted: 'Show completed',
    };
    expect(myTasksSummary({ ...DEFAULT_MY_TASKS, show: 'created', sort: 'priority' }, labels)).toBe(
      'Created by me · Sorted by Priority',
    );
    expect(myTasksSummary(DEFAULT_MY_TASKS, labels)).toBe('My filter');
  });
});

describe('nameError', () => {
  it('turns a duplicate into the dialog line', () => {
    expect(nameError(new ContractError('invalid', 'name'), ' Mine  ')).toBe(
      'You already have a filter called "Mine".',
    );
    expect(nameError(new ContractError('required', 'name'), '')).toBeNull();
    expect(() => nameError(new Error('boom'), 'x')).toThrow('boom');
  });
});

describe('KD-91 waiting for approval', () => {
  it('is saved for a project and for My Tasks, and named', () => {
    const board = { ...DEFAULT_FILTERS, waitingForApproval: true };
    expect(boardToQuery(board)).toEqual({ waitingForApproval: true });
    expect(queryToBoard({ waitingForApproval: true })).toEqual(board);
    expect(boardSummary(board, { me: 'me', tagName: () => null, personName: () => '' })).toBe(
      'Waiting for approval',
    );
    const mine = { ...DEFAULT_MY_TASKS, show: 'to_approve' as const };
    expect(myTasksToQuery(mine, 'me')).toEqual({ waitingForApproval: true });
    expect(queryToMyTasks({ waitingForApproval: true })).toEqual(mine);
    expect(myTasksSummary(mine, { toApprove: 'Waiting for my approval' })).toBe(
      'Waiting for my approval',
    );
  });
});
