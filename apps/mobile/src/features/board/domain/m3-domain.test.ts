import { groupByColumn, DEFAULT_FILTERS, matchesFilters, sortTasks } from '@/data/board';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import {
  addMonths,
  agendaOrder,
  bucketByDay,
  dayLabel,
  dayStats,
  monthGrid,
  monthTitle,
  rescheduleTo,
  weekOf,
  weekStartFrom,
} from './calendar';
import { cardInfo, canWorkOn } from './card';
import {
  allowedColumnIds,
  alsoShownText,
  followsStatusTitle,
  frozenNote,
  linkedMetaText,
  originalDeleteNote,
  wasRefused,
} from './linked';
import {
  copyAssigneesHint,
  copyTagsNote,
  defaultCopyTarget,
  moveLines,
  peopleSubtitle,
  pickerProjects,
  pickerRowState,
} from './m3-flows';
import { buildSwimlanes, defaultLanesBy, laneKeysOf } from './swimlanes';
import {
  headerLabel,
  nextHeaderSort,
  tableCell,
  tableRowLabel,
  toggleColumn,
  visibleColumns,
  editableCell,
  type CellContext,
} from './table';

// Dates follow the phone's region (D16); pin it so expectations are stable.
const NOW = new Date(2026, 11, 5, 10).getTime(); // Saturday 5 Dec 2026
const project = makeProject();

function linked(over: Partial<TaskDoc> = {}): TaskDoc {
  return makeTask({
    id: 'mirror_work__w4',
    kind: 'mirror',
    title: 'Fix printer',
    number: null,
    columnId: 'doing',
    statusCategory: 'in_progress',
    assigneeIds: [],
    responsibleIds: [],
    source: { projectId: 'work', taskId: 'w4' },
    linkState: 'live',
    snapshot: {
      title: 'Fix printer',
      statusLabel: 'Review',
      statusCategory: 'in_progress',
      dueAt: ts(new Date(Date.UTC(2026, 11, 4, 12)).getTime()),
      dueHasTime: false,
      dueDate: '2026-12-04',
      shortId: 'WORK-4',
      projectName: 'Work',
      projectColor: null,
      archived: false,
      updatedAt: ts(0),
    },
    ...over,
  } as Partial<TaskDoc>);
}

describe('Linked task (12A.6)', () => {
  it('card meta reads the original', () => {
    expect(linkedMetaText(linked())).toBe('Work · Review');
    expect(linkedMetaText(linked({ snapshot: { ...linked().snapshot!, archived: true } }))).toBe(
      'Archived in Work',
    );
    expect(linkedMetaText(linked({ linkState: 'frozen' }))).toBe('No longer updated');
  });

  it('names the original status, not its type, above the allowed statuses (D5)', () => {
    expect(followsStatusTitle(linked())).toBe('Follows the original: Review');
    expect(followsStatusTitle(linked({ snapshot: undefined }))).toBe(
      'Follows the original: Not started',
    );
  });

  it('may sit only in statuses of the original type while live', () => {
    expect(allowedColumnIds(project.columns, linked())).toEqual(['doing']);
    expect(allowedColumnIds(project.columns, linked({ linkState: 'frozen' }))).toEqual([
      'todo',
      'doing',
      'done',
    ]);
    expect(allowedColumnIds(project.columns, makeTask())).toBeNull();
  });

  it('card info hides unshared parts and uses the shared due date', () => {
    const info = cardInfo(linked({ priority: 'high' as never }), {
      projectKey: 'HOME',
      columns: project.columns,
      tags: project.tags,
      children: new Map(),
      pinned: new Set(),
      failed: new Set(),
      nowMs: NOW,
    });
    expect(info.priority).toBeNull();
    expect(info.tags).toEqual([]);
    expect(info.linked?.meta).toBe('Work · Review');
    expect(info.due?.overdue).toBe(true);
    expect(info.allowedColumnIds).toEqual(['doing']);
    expect(info.label).toMatch(
      /^Linked task from Work\. Fix printer\. Review in Work\. Doing here\./,
    );
  });

  it('due filters use the shared date; tags and people never match', () => {
    const t = linked();
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, due: 'overdue' }, NOW)).toBe(true);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, assigneeIds: ['me'] }, NOW)).toBe(false);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, priorities: ['none'] }, NOW)).toBe(true);
  });

  it('Viewers and assignees never work on a Linked task', () => {
    expect(canWorkOn(linked(), project, false, 'me')).toBe(false);
    expect(canWorkOn(linked(), project, true, 'me')).toBe(true);
  });

  it('stopped notes name the reason', () => {
    const ctx = {
      viewerId: 'me',
      nameOf: () => 'Amit',
      formatDate: () => '3 Dec',
    };
    expect(frozenNote(linked(), ctx)).toBeNull();
    expect(
      frozenNote(linked({ linkState: 'frozen', frozenReason: 'deleted', frozenAt: ts(1) }), ctx),
    ).toBe('This stopped updating on 3 Dec because the original was deleted.');
    expect(
      frozenNote(
        linked({ linkState: 'frozen', frozenReason: 'no_access', creatorId: 'amit' }),
        ctx,
      ),
    ).toMatch(/because Amit can no longer see the original/);
    expect(
      frozenNote(linked({ linkState: 'frozen', frozenReason: 'no_access', creatorId: 'me' }), ctx),
    ).toMatch(/because you can no longer see/);
  });

  it('original footer and delete note count other projects', () => {
    expect(alsoShownText(makeTask({ mirrorCount: 0 }))).toBeNull();
    expect(alsoShownText(makeTask({ mirrorCount: 1 }))).toBe('Also shown in 1 other project');
    expect(alsoShownText(makeTask({ mirrorCount: 3 }))).toBe('Also shown in 3 other projects');
    expect(originalDeleteNote(makeTask({ mirrorCount: 2 }))).toMatch(/2 other projects/);
  });

  it('refused on sync', () => {
    expect(
      wasRefused(linked({ serverNote: { code: 'mirror_denied', at: ts(1) } } as Partial<TaskDoc>)),
    ).toBe(true);
    expect(wasRefused(linked())).toBe(false);
  });
});

describe('T15 / T19 / T16 flows', () => {
  const other = makeProject({ id: 'work', name: 'Work', memberIds: ['me', 'amit'] });

  it('row states', () => {
    const base = {
      mode: 'add' as const,
      project: other,
      taskProjectId: 'home',
      role: 'member' as const,
      linkedThere: false,
      addedHere: false,
    };
    expect(pickerRowState(base).kind).toBe('eligible');
    expect(pickerRowState({ ...base, linkedThere: true }).kind).toBe('already');
    expect(pickerRowState({ ...base, linkedThere: true, addedHere: true }).kind).toBe('added');
    expect(pickerRowState({ ...base, role: 'viewer' }).kind).toBe('view_only');
    expect(pickerRowState({ ...base, taskProjectId: 'work' }).kind).toBe('hidden');
    expect(pickerRowState({ ...base, mode: 'move', role: 'viewer' }).kind).toBe('view_only');
    expect(pickerRowState({ ...base, mode: 'move', linkedThere: true }).kind).toBe('eligible');
  });

  it('project list: pinned first, not the own project, search', () => {
    const a = makeProject({ id: 'a', name: 'Alpha' });
    const b = makeProject({ id: 'b', name: 'Beta' });
    expect(pickerProjects([a, b, project], 'home', new Set(['b']), '').map((p) => p.id)).toEqual([
      'b',
      'a',
    ]);
    expect(pickerProjects([a, b], 'home', new Set(), 'alp').map((p) => p.id)).toEqual(['a']);
    expect(peopleSubtitle(other)).toBe('2 people');
    expect(peopleSubtitle(makeProject({ personal: true }))).toBe('Only you');
  });

  it('T19 lines appear only when they apply', () => {
    const task = makeTask({
      statusCategory: 'in_progress',
      tagIds: ['t1', 't2'],
      assigneeIds: ['priya'],
      parentId: 'p1',
      mirrorCount: 1,
    });
    const target = makeProject({
      id: 'work',
      name: 'Work',
      memberIds: ['me'],
      tags: { x: { name: 'errands', color: 'blue' } },
    });
    const { title, lines } = moveLines({
      task,
      sourceTags: project.tags,
      target,
      subtaskCount: 2,
      parentShortId: 'HOME-3',
      nameOf: () => 'Priya',
    });
    expect(title).toBe('Move to Work?');
    expect(lines).toEqual([
      'It goes to Doing with a new ID.',
      'Its 2 subtasks move with it.',
      'It will no longer be a subtask of HOME-3.',
      "Tags Work doesn't have are removed: Urgent.",
      "Priya isn't a Member of Work and will see only their own tasks there.",
      'Its Linked tasks in other projects keep following it.',
    ]);
    const plain = moveLines({
      task: makeTask(),
      sourceTags: {},
      target,
      subtaskCount: 0,
      parentShortId: null,
      nameOf: () => '',
    });
    expect(plain.lines).toEqual(['It goes to To do with a new ID.']);
  });

  it('T16 defaults and notes', () => {
    expect(defaultCopyTarget('home', [project])).toBe('home');
    expect(
      defaultCopyTarget('home', [other, makeProject({ id: 'personal_me', personal: true })]),
    ).toBe('personal_me');
    // KD-101: the Default project, unless tasks can't be added there.
    const personal = makeProject({ id: 'personal_me', personal: true });
    expect(defaultCopyTarget('home', [personal, other], other.id)).toBe(other.id);
    expect(defaultCopyTarget('home', [project, other], other.id)).toBe('home');
    expect(defaultCopyTarget('home', [personal], other.id)).toBe('personal_me');
    expect(copyTagsNote([makeTask({ tagIds: ['t1'] })], project.tags, other)).toBeNull();
    expect(
      copyTagsNote([makeTask({ tagIds: ['t1'] })], project.tags, { name: 'W', tags: {} }),
    ).toBe('Tags not in W are left out: Errands.');
    expect(copyAssigneesHint([makeTask({ assigneeIds: ['zed'] })], other)).toMatch(
      /Members of Work see only their own tasks/,
    );
  });
});

describe('J14 Table (12A.10)', () => {
  const ctx: CellContext = {
    projectKey: 'HOME',
    statusName: (id) => project.columns.find((c) => c.id === id)?.name ?? '',
    tags: project.tags,
    personName: (id) => ({ amit: 'Amit', priya: 'Priya', ravi: 'Ravi' })[id] ?? id,
    nowMs: NOW,
  };

  it('columns: defaults, fixed order, show / hide', () => {
    expect(visibleColumns(null, 1)).toEqual(['status', 'due', 'priority']);
    expect(visibleColumns(null, 3)).toEqual(['status', 'due', 'priority', 'assignees']);
    expect(visibleColumns(['id', 'status', 'nope'], 1)).toEqual(['status', 'id']);
    expect(toggleColumn(['status', 'id'], 'tags', true)).toEqual(['status', 'tags', 'id']);
    expect(toggleColumn(['status', 'id'], 'status', false)).toEqual(['id']);
  });

  it('header taps cycle asc → desc → manual and share J4 sort', () => {
    const f = { sort: 'manual' as const, direction: 'asc' as const };
    expect(nextHeaderSort(f, 'due')).toEqual({ sort: 'dueAt', direction: 'asc' });
    expect(nextHeaderSort({ sort: 'dueAt', direction: 'asc' }, 'due')).toEqual({
      sort: 'dueAt',
      direction: 'desc',
    });
    expect(nextHeaderSort({ sort: 'dueAt', direction: 'desc' }, 'due')).toEqual({
      sort: 'manual',
      direction: 'asc',
    });
    expect(nextHeaderSort(f, 'task')).toEqual({ sort: 'title', direction: 'asc' });
    expect(nextHeaderSort(f, 'tags')).toBeNull();
    expect(headerLabel({ sort: 'dueAt', direction: 'asc' }, 'due')).toBe(
      'Sort by Due date. Sorted ascending.',
    );
  });

  it('title sort', () => {
    const list = sortTasks(
      [makeTask({ id: 'b', title: 'beta' }), makeTask({ id: 'a', title: 'Alpha' })],
      'title',
      'asc',
    );
    expect(list.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('cells and row label', () => {
    const task = makeTask({
      columnId: 'doing',
      priority: 'high',
      assigneeIds: ['amit', 'priya', 'ravi'],
      tagIds: ['t1', 't2'],
      dueAt: ts(new Date(2026, 11, 4, 12).getTime()),
      timeLoggedMinutes: 150,
      subtaskCount: 3,
      subtaskDoneCount: 1,
    });
    expect(tableCell(task, 'assignees', ctx).text).toBe('Amit, Priya +1');
    expect(tableCell(task, 'tags', ctx).text).toBe('Errands +1');
    expect(tableCell(task, 'time', ctx).text).toBe('2h 30m');
    expect(tableCell(task, 'subtasks', ctx).text).toBe('1/3');
    expect(tableCell(task, 'id', ctx).text).toBe('HOME-12');
    expect(tableCell(task, 'due', ctx).tone).toBe('destructive');
    expect(tableCell(makeTask(), 'due', ctx).text).toBe('—');
    expect(tableRowLabel(task, ['status', 'due', 'priority', 'assignees'], ctx)).toBe(
      'Buy router. Status Doing. Due Yesterday, overdue. Priority High. Assigned to Amit, Priya, Ravi.',
    );
    expect(tableCell(makeTask({ timeLoggedMinutes: 45 }), 'time', ctx).text).toBe('45m');
    expect(tableCell(makeTask({ timeLoggedMinutes: 1620 }), 'time', ctx).text).toBe('1d 3h');
  });

  it('a repeating task: how often in the Due cell, which is not edited (KD-86)', () => {
    const recurrence = { freq: 'daily', interval: 1, seriesId: 't1', ends: { type: 'never' } };
    const task = makeTask({ recurrence } as never);
    expect(tableCell(task, 'due', ctx)).toEqual({
      text: 'Every day',
      spoken: 'Repeats every day',
      repeats: true,
    });
    expect(editableCell(task, 'due')).toBeNull();
    expect(editableCell(task, 'priority')).toBe('priority');
    const spent = makeTask({ recurrence: { ...recurrence, nextTaskId: 't1_r1' } } as never);
    expect(tableCell(spent, 'due', ctx).text).toBe('—');
    expect(editableCell(spent, 'due')).toBe('due');
  });

  it('Linked tasks: only status editable, unshared cells empty', () => {
    const l = linked();
    expect(editableCell(l, 'status')).toBe('status');
    expect(editableCell(l, 'due')).toBeNull();
    expect(tableCell(l, 'priority', ctx).text).toBe('—');
    expect(tableCell(l, 'id', ctx).text).toBe('WORK-4');
    expect(tableCell(l, 'due', ctx).text).toBe('Yesterday');
  });
});

describe('J15 Calendar (12A.11)', () => {
  it('month grid starts on the locale week start', () => {
    const mon = monthGrid(2026, 11, 1);
    expect(mon[0]?.[0]).toEqual({ key: '2026-11-30', day: 30, inMonth: false });
    expect(mon[0]?.[1]?.key).toBe('2026-12-01');
    const sun = monthGrid(2026, 11, 0);
    expect(sun[0]?.[0]?.key).toBe('2026-11-29');
    expect(mon.every((w) => w.length === 7)).toBe(true);
    expect(weekOf('2026-12-05', 1).map((d) => d.key)[0]).toBe('2026-11-30');
    expect(monthTitle(2026, 11)).toBe('December 2026');
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(weekStartFrom(1)).toBe(0);
    expect(weekStartFrom(2)).toBe(1);
  });

  it('buckets by floating day, agenda timed first', () => {
    const dateOnly = makeTask({
      id: 'd',
      priority: 'low',
      dueAt: ts(Date.UTC(2026, 11, 5, 12)),
      dueDate: '2026-12-05',
    });
    const urgent = makeTask({
      id: 'u',
      priority: 'urgent',
      dueAt: ts(Date.UTC(2026, 11, 5, 12)),
      dueDate: '2026-12-05',
    });
    const timed = makeTask({
      id: 't',
      dueAt: ts(new Date(2026, 11, 5, 9, 30).getTime()),
      dueHasTime: true,
    });
    const none = makeTask({ id: 'n' });
    const { byDay, undated } = bucketByDay([dateOnly, urgent, timed, none]);
    expect(undated.map((t) => t.id)).toEqual(['n']);
    expect(agendaOrder(byDay.get('2026-12-05') ?? []).map((t) => t.id)).toEqual(['t', 'u', 'd']);
    const stats = dayStats(byDay, '2026-12-06');
    expect(stats.get('2026-12-05')).toEqual({ count: 3, overdue: 3 });
    expect(dayLabel('2026-12-05', stats.get('2026-12-05'), true)).toBe(
      'Saturday 5 December, 3 tasks, 3 overdue, selected',
    );
    expect(dayLabel('2026-12-07', undefined, false)).toBe('Monday 7 December, no tasks');
  });

  it('reschedule keeps a set time', () => {
    const timed = makeTask({
      dueAt: ts(new Date(2026, 11, 5, 9, 30).getTime()),
      dueHasTime: true,
    });
    const r = rescheduleTo(timed, '2026-12-09');
    expect(r.dueHasTime).toBe(true);
    expect(new Date(r.dueAt).getDate()).toBe(9);
    expect(new Date(r.dueAt).getHours()).toBe(9);
    expect(new Date(r.dueAt).getMinutes()).toBe(30);
    const d = rescheduleTo(makeTask(), '2026-12-09');
    expect(d).toEqual({ dueAt: new Date(2026, 11, 9, 12).getTime(), dueHasTime: false });
  });
});

describe('J16 Swimlanes (12A.12)', () => {
  const groups = groupByColumn(
    project.columns,
    [
      makeTask({ id: 'a', assigneeIds: ['me', 'amit'], priority: 'high' }),
      makeTask({ id: 'b', columnId: 'doing', statusCategory: 'in_progress' }),
      linked({ columnId: 'doing' }),
    ],
    DEFAULT_FILTERS,
    NOW,
  );
  const ctx = {
    me: 'me',
    personName: (id: string) => (id === 'amit' ? 'Amit' : id),
    tags: project.tags,
  };

  it('defaults and lane keys', () => {
    expect(defaultLanesBy(1)).toBe('priority');
    expect(defaultLanesBy(2)).toBe('assignee');
    expect(laneKeysOf(linked(), 'priority')).toEqual(['no-priority']);
    expect(laneKeysOf(linked(), 'tag')).toEqual(['linked']);
    expect(laneKeysOf(makeTask({ tagIds: [] }), 'tag')).toEqual(['no-tag']);
  });

  it('assignee lanes: you, others A–Z, Unassigned, Linked tasks; multi-assignee in each', () => {
    const m = buildSwimlanes(groups, 'assignee', ctx);
    expect(m.lanes.map((l) => l.key)).toEqual(['me', 'amit', 'unassigned', 'linked']);
    expect(m.lanes[0]?.title).toBe('You');
    expect(
      m.cells
        .get('todo')
        ?.get('me')
        ?.map((t) => t.id),
    ).toEqual(['a']);
    expect(
      m.cells
        .get('todo')
        ?.get('amit')
        ?.map((t) => t.id),
    ).toEqual(['a']);
    expect(m.cells.get('doing')?.get('linked')?.length).toBe(1);
  });

  it('priority lanes hide lanes empty everywhere', () => {
    const m = buildSwimlanes(groups, 'priority', ctx);
    expect(m.lanes.map((l) => l.key)).toEqual(['high', 'no-priority']);
  });
});
