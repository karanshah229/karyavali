import type { FieldDef } from '@karyavali/shared';

import {
  countActiveFilters,
  DEFAULT_FILTERS,
  groupForList,
  matchesFilters,
  sortTasks,
  type BoardFilters,
} from '@/data/board';
import { makeTask } from '@/features/tasks/__fixtures__/tasks';

import { boardToQuery, queryToBoard } from './saved-filter-query';
import { buildSwimlanes, laneKeysOf } from './swimlanes';
import {
  headerSortKey,
  nextHeaderSort,
  tableCell,
  tableRowLabel,
  toggleColumn,
  visibleColumns,
  type CellContext,
} from './table';

const defs: Record<string, FieldDef<unknown>> = {
  cost: {
    name: 'Cost',
    type: 'number',
    options: [],
    order: 'a0',
    createdAt: null,
    deletedAt: null,
  },
  room: {
    name: 'Room',
    type: 'select',
    options: [
      { id: 'k', name: 'Kitchen' },
      { id: 'b', name: 'Bath' },
    ],
    order: 'a1',
    createdAt: null,
    deletedAt: null,
  },
  ref: {
    name: 'Booking',
    type: 'text',
    options: [],
    order: 'a2',
    createdAt: null,
    deletedAt: null,
  },
};
const now = new Date(2026, 11, 5, 9).getTime();
const f = (patch: Partial<BoardFilters>): BoardFilters => ({ ...DEFAULT_FILTERS, ...patch });

const cheap = makeTask({ id: 'a', title: 'Paint', order: 'a0', fields: { cost: 10, room: 'b' } });
const dear = makeTask({ id: 'b', title: 'Tiles', order: 'a1', fields: { cost: 900, room: 'k' } });
const none = makeTask({ id: 'c', title: 'Plan', order: 'a2', fields: { ref: 'PNR 42X' } });

describe('M4 field filters, sort and search (12B.6)', () => {
  it('filters by Select options and Empty', () => {
    const filters = f({ fields: { room: { kind: 'options', optionIds: ['k'], empty: true } } });
    const shown = [cheap, dear, none].filter((t) => matchesFilters(t, filters, now, '', 'H', defs));
    expect(shown.map((t) => t.id)).toEqual(['b', 'c']);
    expect(countActiveFilters(filters)).toBe(1);
  });

  it('ignores filters on deleted fields', () => {
    const gone = { ...defs, room: { ...(defs.room as FieldDef<unknown>), deletedAt: 1 } };
    const filters = f({ fields: { room: { kind: 'options', optionIds: ['k'] } } });
    expect(matchesFilters(cheap, filters, now, '', 'H', gone)).toBe(true);
  });

  it('searches Text values and option names', () => {
    expect(matchesFilters(none, f({}), now, 'pnr', 'H', defs)).toBe(true);
    expect(matchesFilters(dear, f({}), now, 'kitchen', 'H', defs)).toBe(true);
    expect(matchesFilters(dear, f({}), now, 'bath', 'H', defs)).toBe(false);
  });

  it('sorts by a Number field with empty values last both ways', () => {
    const asc = sortTasks([none, dear, cheap], 'field:cost', 'asc', defs).map((t) => t.id);
    const desc = sortTasks([none, dear, cheap], 'field:cost', 'desc', defs).map((t) => t.id);
    expect(asc).toEqual(['a', 'b', 'c']);
    expect(desc).toEqual(['b', 'a', 'c']);
  });

  it('groups the List by a Select field in option order, then "No Room"', () => {
    const groups = groupForList([cheap, dear, none], 'field:room', f({}), now, {}, defs);
    expect(groups.map((g) => g.title)).toEqual(['Kitchen', 'Bath', 'No Room']);
  });

  it('saves and restores field filters and field sorts', () => {
    const filters = f({
      sort: 'field:cost',
      direction: 'desc',
      group: 'field:room',
      fields: { cost: { kind: 'presence', has: true } },
    });
    const q = boardToQuery(filters);
    expect(q.sort).toBe('field:cost:desc');
    expect(queryToBoard(q)).toMatchObject({
      sort: 'field:cost',
      direction: 'desc',
      group: 'field:room',
      fields: { cost: { kind: 'presence', has: true } },
    });
  });
});

describe('M4 lanes and Table columns', () => {
  it('puts tasks in lanes by a Select field', () => {
    expect(laneKeysOf(cheap, 'field:room')).toEqual(['field-b']);
    expect(laneKeysOf(none, 'field:room')).toEqual(['field-none']);
    const model = buildSwimlanes(
      [
        {
          column: { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
          tasks: [cheap, dear, none],
          total: 3,
        },
      ],
      'field:room',
      { me: null, personName: () => '', tags: {}, fieldDefs: defs },
    );
    expect(model.lanes.map((l) => l.title)).toEqual(['Kitchen', 'Bath', 'No Room']);
  });

  it('adds field columns, off by default, after the built-ins', () => {
    expect(visibleColumns(null, 1, defs)).toEqual(['status', 'due', 'priority']);
    const on = toggleColumn(['status'], 'field-cost', true, defs);
    expect(on).toEqual(['status', 'field-cost']);
    expect(visibleColumns(on, 1, defs)).toEqual(['status', 'field-cost']);
  });

  it('renders field cells and sorts Number headers only', () => {
    const ctx: CellContext = {
      projectKey: 'H',
      statusName: () => 'To do',
      tags: {},
      personName: () => '',
      nowMs: now,
      fieldDefs: defs,
    };
    expect(tableCell(dear, 'field-cost', ctx).text).toBe('900');
    expect(tableCell(none, 'field-cost', ctx).text).toBe('—');
    expect(tableRowLabel(dear, ['field-room'], ctx)).toBe('Tiles. Room Kitchen.');
    expect(headerSortKey('field-cost', defs)).toBe('field:cost');
    expect(headerSortKey('field-ref', defs)).toBeNull();
    expect(nextHeaderSort(f({}), 'field-cost', defs)).toEqual({
      sort: 'field:cost',
      direction: 'asc',
    });
  });
});
