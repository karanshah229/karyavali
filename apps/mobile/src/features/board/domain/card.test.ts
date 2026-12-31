import { defaultColumns } from '@karyavali/shared';

import { toTaskDoc } from '@/data/mappers';

import {
  canWorkOn,
  cardInfo,
  childrenByParent,
  menuNote,
  projectFootnote,
  type CardContext,
} from './card';

const NOW = new Date(2026, 10, 30, 10).getTime(); // Monday
const DAY = 86_400_000;
const stamp = (ms: number) => ({ toMillis: () => ms });

const base = (over: Parameters<typeof toTaskDoc>[2] = {}) =>
  toTaskDoc('home', 't1', {
    title: 'Buy router',
    columnId: 'doing',
    statusCategory: 'in_progress',
    ...over,
  });

function ctx(over: Partial<CardContext> = {}): CardContext {
  return {
    projectKey: 'HOME',
    columns: defaultColumns(),
    tags: {
      a: { name: 'Errand', color: 'blue' },
      b: { name: 'Shop', color: 'red' },
      c: { name: 'Big', color: 'green' },
    },
    children: new Map(),
    pinned: new Set(),
    failed: new Set(),
    nowMs: NOW,
    ...over,
  };
}

describe('cardInfo', () => {
  it('composes the screen-reader label in spec order', () => {
    const task = base({
      number: 12,
      dueAt: stamp(NOW - 2 * DAY),
      priority: 'high',
      tagIds: ['a'],
      checklist: [
        { id: '1', text: 'x', done: true },
        { id: '2', text: 'y', done: false },
      ],
    });
    const kids = childrenByParent([
      toTaskDoc('home', 's1', { parentId: 't1', statusCategory: 'done' }),
      toTaskDoc('home', 's2', { parentId: 't1', statusCategory: 'open' }),
      toTaskDoc('home', 's3', { parentId: 't1', statusCategory: 'open' }),
    ]);
    const info = cardInfo(task, ctx({ children: kids }));
    expect(info.shortId).toBe('HOME-12');
    expect(info.due).toMatchObject({ overdue: true });
    expect(info.subtasks).toEqual({ done: 1, total: 3 });
    expect(info.label).toBe(
      'Buy router. HOME-12. In progress. Due Sat 28 Nov, overdue. High priority. 1 of 3 subtasks done. 1 of 2 checklist items done. Tags Errand',
    );
  });

  it('a repeating task says how often instead of a due date (KD-86)', () => {
    const recurrence = { freq: 'daily', interval: 1, seriesId: 't1', ends: { type: 'never' } };
    const info = (over: object) => cardInfo(base({ recurrence, ...over } as never), ctx());
    expect(info({})).toMatchObject({ due: null, repeat: 'Every day' });
    expect(info({}).label).toContain('Repeats every day');
    // A date from before: the date with the icon, said once.
    const dated = info({ dueAt: stamp(NOW + 3 * DAY) });
    expect(dated).toMatchObject({ repeat: null, due: { repeats: 'Repeats daily' } });
    expect(dated.label.match(/Repeats/g)).toHaveLength(1);
    // Nothing on a task that is done or whose next one is there.
    expect(info({ statusCategory: 'done' }).repeat).toBeNull();
    expect(info({ recurrence: { ...recurrence, nextTaskId: 't1_r1' } }).repeat).toBeNull();
  });

  it('shows Pending, pin, sync failure and caps tags at two', () => {
    const task = base({ tagIds: ['a', 'b', 'c'] });
    const info = cardInfo(task, ctx({ pinned: new Set(['home/t1']), failed: new Set(['t1']) }));
    expect(info.pending).toBe(true);
    expect(info.pinned).toBe(true);
    expect(info.failed).toBe(true);
    expect(info.tags).toHaveLength(2);
    expect(info.moreTags).toBe(1);
    expect(info.label).toContain('Not synced yet');
    expect(info.label).toContain('Not saved');
  });

  it('never marks a done task overdue', () => {
    const info = cardInfo(base({ statusCategory: 'done', dueAt: stamp(NOW - 3 * DAY) }), ctx());
    expect(info.due?.overdue).toBe(false);
  });
});

describe('card rights (12.1, F3 Viewer variants)', () => {
  const open = { archived: false };
  const archived = { archived: true };
  const mine = { assigneeIds: ['me'] };
  const theirs = { assigneeIds: ['amit'] };

  it('lets an assigned Viewer work on their own task only, never in an archived project', () => {
    expect(canWorkOn(mine, open, false, 'me')).toBe(true);
    expect(canWorkOn(theirs, open, false, 'me')).toBe(false);
    expect(canWorkOn(mine, archived, false, 'me')).toBe(false);
    expect(canWorkOn(theirs, open, true, 'me')).toBe(true);
    // KD-77: assigned to a task above it.
    expect(canWorkOn({ ...theirs, inheritedIds: ['me'] }, open, false, 'me')).toBe(true);
  });

  it('shows the archived note only for archived projects and the Viewer note otherwise', () => {
    expect(menuNote(archived, false, false)).toBe('This project is archived.');
    expect(menuNote(open, false, false)).toBe('You can view this project but not change it.');
    expect(menuNote(open, false, true)).toBeUndefined();
    expect(menuNote(open, true, true)).toBeUndefined();
  });
});

describe('projectFootnote (J3 Viewer)', () => {
  it('tells Viewers they can view the project, and nobody else', () => {
    expect(projectFootnote({ archived: false }, 'viewer')).toBe('You can view this project.');
    expect(projectFootnote({ archived: false }, 'member')).toBeNull();
    expect(projectFootnote({ archived: false }, 'owner')).toBeNull();
    expect(projectFootnote({ archived: false }, null)).toBeNull();
    expect(projectFootnote({ archived: true }, 'viewer')).toBeNull();
    expect(projectFootnote(null, 'viewer')).toBeNull();
  });
});

it('a card that waits for its approver says so in words (KD-94)', () => {
  const approval = { ownerId: 'amit', memberIds: ['amit', 'raj'], approver: 'raj' };
  const task = base({ completion: { mode: 'any', doneBy: { amit: stamp(1) } } } as never);
  const info = cardInfo(task, ctx({ approval }));
  expect(info.waiting).toBe('Waiting for approval');
  expect(info.label).toContain('Waiting for approval');
  expect(cardInfo(task, ctx()).waiting).toBeNull();
});
