import { defaultColumns, type Column } from '@karyavali/shared';

import { categoryFor, placeOf, switchLock } from './status-form';

const cols = defaultColumns();
const byId = (id: string) => cols.find((c) => c.id === id) as Column;

describe('status form (D5)', () => {
  it('derives the type from the switch and the place', () => {
    expect(categoryFor(true, { first: true })).toBe('done');
    expect(categoryFor(false, { first: false })).toBe('in_progress');
    expect(categoryFor(false, { first: true })).toBe('open');
    // Editing keeps an existing not-done type (a first status stays Not started).
    expect(categoryFor(false, { first: false, current: 'open' })).toBe('open');
    expect(categoryFor(false, { first: true, current: 'in_progress' })).toBe('in_progress');
  });

  it('locks the switch when the project would lose its only done or start status', () => {
    expect(switchLock(cols, byId('done'), false)).toBe('only_done');
    expect(switchLock(cols, byId('todo'), true)).toBe('only_start');
    expect(switchLock(cols, byId('doing'), false)).toBeNull();
    expect(switchLock(cols, null, false)).toBeNull();
    const twoDone: Column[] = [
      ...cols,
      { id: 'shipped', name: 'Shipped', category: 'done', order: 'a3' },
    ];
    expect(switchLock(twoDone, byId('done'), false)).toBeNull();
  });

  it('finds the place of a status', () => {
    expect(placeOf(cols, 'todo')).toBeNull();
    expect(placeOf(cols, 'done')).toBe('doing');
  });
});
