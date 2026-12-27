import { defaultColumns, keyBetween } from '@karyavali/shared';

import { BS } from '@/features/board/strings';
import { makeTask, ts } from '@/features/tasks/__fixtures__/tasks';
import { useLocaleStore } from '@/i18n/locale';

import {
  countActiveFilters,
  foldQuickChips,
  DEFAULT_FILTERS,
  groupByColumn,
  groupForList,
  matchesFilters,
  orderAtEnd,
  orderAtIndex,
  sanitiseKey,
  sortTasks,
  type BoardFilters,
} from './board';
import { dayOffset, formatDueDate, isDueToday, isOverdue } from './dates';
import { projectIdFromTaskPath, toPin, toProjectDoc, toTaskDoc } from './mappers';

import type { TaskDoc } from './types';

const NOW = new Date(2026, 10, 30, 10, 0, 0).getTime(); // Mon 30 Nov 2026, 10:00 local
const DAY = 86_400_000;
const stamp = (ms: number) => ({ toMillis: () => ms });

function task(id: string, over: Partial<TaskDoc> = {}): TaskDoc {
  return toTaskDoc('p1', id, {
    title: `Task ${id}`,
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    ...over,
  });
}

const f = (over: Partial<BoardFilters> = {}): BoardFilters => ({ ...DEFAULT_FILTERS, ...over });

describe('mappers', () => {
  it('fills task defaults and keeps sync meta', () => {
    const t = toTaskDoc('p', 't', { title: 'X' }, { pending: true, fromCache: true });
    expect(t).toMatchObject({
      id: 't',
      projectId: 'p',
      priority: null,
      tagIds: [],
      checklist: [],
      deletedAt: null,
      archived: false,
      pending: true,
      fromCache: true,
    });
  });

  it('sorts project columns and flags the Personal project', () => {
    const cols = defaultColumns().reverse();
    const p = toProjectDoc('personal_abc', { name: 'Personal', columns: cols });
    expect(p.columns.map((c) => c.id)).toEqual(['todo', 'doing', 'done']);
    expect(p.personal).toBe(true);
    expect(p.defaultCompletionMode).toBe('any');
    expect(p.defaultAssignee).toBeNull();
    // KD-41: 'creator' or a personId; anything else reads as none.
    expect(toProjectDoc('p', { defaultAssignee: 'creator' }).defaultAssignee).toBe('creator');
    expect(toProjectDoc('p', { defaultAssignee: 'asha' }).defaultAssignee).toBe('asha');
    expect(toProjectDoc('p', { defaultAssignee: '' }).defaultAssignee).toBeNull();
  });

  it('reads the project id from a task path', () => {
    expect(projectIdFromTaskPath('projects/home/tasks/t1')).toBe('home');
    expect(projectIdFromTaskPath('nope')).toBe('');
  });

  it('drops malformed pins', () => {
    expect(toPin('x', { kind: 'project', projectId: 'p', order: 'a0' })).toMatchObject({
      kind: 'project',
      taskId: null,
    });
    expect(toPin('y', { projectId: 'p' })).toBeNull();
  });
});

describe('dates', () => {
  it('computes day offsets and labels', () => {
    expect(dayOffset(NOW + DAY, NOW)).toBe(1);
    expect(formatDueDate(NOW, NOW)).toBe('Today');
    expect(formatDueDate(NOW + DAY, NOW)).toBe('Tomorrow');
    expect(formatDueDate(NOW - DAY, NOW)).toBe('Yesterday');
    expect(formatDueDate(NOW + 4 * DAY, NOW)).toBe('Fri');
    expect(formatDueDate(NOW + 10 * DAY, NOW)).toBe('Thu 10 Dec');
    expect(formatDueDate(new Date(2027, 0, 5).getTime(), NOW)).toMatch(/2027/);
  });

  it('treats date-only due dates as overdue from the next day', () => {
    const earlierToday = NOW - 3_600_000;
    expect(isOverdue(earlierToday, false, NOW)).toBe(false);
    expect(isOverdue(earlierToday, true, NOW)).toBe(true);
    expect(isOverdue(NOW - DAY, false, NOW)).toBe(true);
    expect(isOverdue(null, false, NOW)).toBe(false);
    expect(isDueToday(earlierToday, NOW)).toBe(true);
  });
});

describe('filters', () => {
  const overdue = task('o', { dueAt: stamp(NOW - 2 * DAY) });
  const soon = task('s', { dueAt: stamp(NOW + 2 * DAY), priority: 'urgent', tagIds: ['t1'] });
  const later = task('l', { dueAt: stamp(NOW + 20 * DAY), priority: 'low' });
  const none = task('n', { statusCategory: 'done' });

  it('passes everything with default filters', () => {
    for (const t of [overdue, soon, later, none]) expect(matchesFilters(t, f(), NOW)).toBe(true);
    expect(countActiveFilters(f())).toBe(0);
  });

  it('applies quick chips with AND', () => {
    const quick = f({ quick: ['dueSoon', 'high'] });
    expect([overdue, soon, later, none].filter((t) => matchesFilters(t, quick, NOW))).toEqual([
      soon,
    ]);
    expect(countActiveFilters(quick)).toBe(2);
    expect(matchesFilters(overdue, f({ quick: ['overdue'] }), NOW)).toBe(true);
    expect(matchesFilters(soon, f({ quick: ['overdue'] }), NOW)).toBe(false);
  });

  it('Due soon is a Due choice, and old quick chips fold into the sections (F-5h)', () => {
    const soonDue = f({ due: 'soon' });
    expect([overdue, soon, later, none].filter((t) => matchesFilters(t, soonDue, NOW))).toEqual([
      soon,
    ]);
    const folded = foldQuickChips(f({ quick: ['dueSoon', 'high'] }));
    expect(folded).toMatchObject({ due: 'soon', priorities: ['urgent', 'high'], quick: [] });
    expect([overdue, soon, later, none].filter((t) => matchesFilters(t, folded, NOW))).toEqual([
      soon,
    ]);
    expect(foldQuickChips(f({ due: 'week', quick: ['overdue'] })).quick).toEqual(['overdue']);
    expect(foldQuickChips(f({ priorities: ['low'], quick: ['high'] })).quick).toEqual(['high']);
    const plain = f();
    expect(foldQuickChips(plain)).toBe(plain);
  });

  it('filters by status type, priority, due and tags', () => {
    expect(matchesFilters(none, f({ categories: ['open', 'in_progress'] }), NOW)).toBe(false);
    expect(matchesFilters(none, f({ priorities: ['none'] }), NOW)).toBe(true);
    expect(matchesFilters(later, f({ priorities: ['high'] }), NOW)).toBe(false);
    expect(matchesFilters(soon, f({ due: 'week' }), NOW)).toBe(true);
    expect(matchesFilters(later, f({ due: 'week' }), NOW)).toBe(false);
    expect(matchesFilters(none, f({ due: 'none' }), NOW)).toBe(true);
    expect(matchesFilters(overdue, f({ due: 'overdue' }), NOW)).toBe(true);
    expect(matchesFilters(soon, f({ tagIds: ['t1'] }), NOW)).toBe(true);
    expect(matchesFilters(later, f({ tagIds: ['t1'] }), NOW)).toBe(false);
  });

  it('searches title and short id, accent-insensitive', () => {
    const t = task('x', { title: 'Café order', number: 12 });
    expect(matchesFilters(t, f(), NOW, 'cafe')).toBe(true);
    expect(matchesFilters(t, f(), NOW, 'home-12', 'HOME')).toBe(true);
    expect(matchesFilters(t, f(), NOW, 'tea')).toBe(false);
  });
});

describe('sort and group', () => {
  const a = task('a', { order: 'a2', priority: 'low', dueAt: stamp(NOW + DAY) });
  const b = task('b', { order: 'a0', priority: 'urgent' });
  const c = task('c', { order: 'a1', priority: null, dueAt: stamp(NOW) });

  it('sorts manually by order key, and by due date with missing last', () => {
    expect(sortTasks([a, b, c], 'manual', 'asc').map((t) => t.id)).toEqual(['b', 'c', 'a']);
    expect(sortTasks([a, b, c], 'dueAt', 'asc').map((t) => t.id)).toEqual(['c', 'a', 'b']);
    expect(sortTasks([a, b, c], 'dueAt', 'desc').map((t) => t.id)).toEqual(['a', 'c', 'b']);
    expect(sortTasks([a, b, c], 'priority', 'desc').map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('groups into columns and rescues tasks in a missing column', () => {
    const cols = defaultColumns();
    const lost = task('lost', { columnId: 'gone', statusCategory: 'done' });
    const doing = task('d', { columnId: 'doing', statusCategory: 'in_progress' });
    const groups = groupByColumn(cols, [a, b, lost, doing], f({ quick: ['high'] }), NOW);
    expect(groups.map((g) => g.column.id)).toEqual(['todo', 'doing', 'done']);
    expect(groups[0]?.total).toBe(2);
    expect(groups[0]?.tasks.map((t) => t.id)).toEqual(['b']);
    expect(groups[2]?.total).toBe(1);
  });

  it('groups the list view by priority, due date and tag', () => {
    const byPriority = groupForList([a, b, c], 'priority', f(), NOW, {});
    expect(byPriority.map((s) => s.key)).toEqual(['urgent', 'low', 'none']);
    const byDue = groupForList([a, b, c], 'due', f(), NOW, {});
    expect(byDue.map((s) => s.key)).toEqual(['today', 'week', 'none']);
    const tagged = task('t', { tagIds: ['x'] });
    const byTag = groupForList([a, tagged], 'tag', f(), NOW, { x: { name: 'Home' } });
    expect(byTag.map((s) => s.title)).toEqual(['Home', 'No tag']);
    expect(groupForList([a], 'none', f(), NOW, {})[0]?.tasks).toHaveLength(1);
  });
});

describe('ordering', () => {
  it('produces keys between neighbours', () => {
    const list = [{ order: 'a0' }, { order: 'a1' }];
    const first = orderAtIndex(list, 0);
    const middle = orderAtIndex(list, 1);
    const last = orderAtIndex(list, 2);
    expect(first < 'a0').toBe(true);
    expect(middle > 'a0' && middle < 'a1').toBe(true);
    expect(last > 'a1').toBe(true);
    expect(orderAtIndex([], 0)).toBe(keyBetween(null, null));
  });

  it('recovers from duplicate and broken keys', () => {
    const dupes = [{ order: 'a1' }, { order: 'a1' }];
    expect(orderAtIndex(dupes, 1) > 'a1').toBe(true);
    expect(orderAtIndex([{ order: '!!' }, { order: 'a0' }], 1) < 'a0').toBe(true);
  });

  it('appends after the largest valid key', () => {
    expect(orderAtEnd([{ order: 'a3' }, { order: 'a1' }, { order: 'bad!' }]) > 'a3').toBe(true);
    expect(orderAtEnd([])).toBe('a0');
  });
});

describe('keys', () => {
  it('sanitises typed keys', () => {
    expect(sanitiseKey('ho-me 12x')).toBe('HOME1');
  });
});

describe('list view group titles in the app language (D16)', () => {
  afterEach(() => useLocaleStore.setState({ locale: 'en' }));
  it('names priority, due and ungrouped sections', () => {
    useLocaleStore.setState({ locale: 'de' });
    const a = task('a', { priority: 'high' });
    expect(groupForList([a], 'priority', f(), NOW, {}).map((s) => s.title)).toEqual(['Hoch']);
    expect(groupForList([a], 'none', f(), NOW, {})[0]?.title).toBe('Aufgaben');
    expect(groupForList([a], 'due', f(), NOW, {})[0]?.title).toBe(BS.filters.dueOptions.none);
  });
});

describe('KD-91 waiting for approval', () => {
  const project = { ownerId: 'o', memberIds: ['o', 'r'], approver: 'r' };
  const finished = { completion: { mode: 'any' as const, doneBy: { me: ts(1) } } };
  it('shows only tasks that wait for someone, and counts as one filter', () => {
    const waiting = f({ waitingForApproval: true });
    const pass = (t: ReturnType<typeof makeTask>, p: typeof project | null = project) =>
      matchesFilters(t, waiting, NOW, '', '', undefined, p);
    expect(pass(makeTask(finished))).toBe(true);
    expect(pass(makeTask({}))).toBe(false);
    expect(pass(makeTask({ ...finished, statusCategory: 'done' }))).toBe(false);
    expect(pass(makeTask({ ...finished, approver: 'none' }))).toBe(false);
    expect(pass(makeTask(finished), null)).toBe(false);
    expect(countActiveFilters(waiting)).toBe(1);
  });
});
