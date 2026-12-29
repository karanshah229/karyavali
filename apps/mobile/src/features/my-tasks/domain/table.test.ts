import { makeTask, ts } from '@/features/tasks/__fixtures__/tasks';

import {
  DEFAULT_TABLE_SORT,
  MY_TABLE_COLUMNS,
  myTableColumns,
  myTableSort,
  nextTableSort,
  rowWindow,
  sortTable,
  topRow,
} from './table';

const DAY = 86_400_000;

describe('columns', () => {
  it('starts with Project, Status, Due date and Priority', () => {
    expect(myTableColumns(undefined)).toEqual(['project', 'status', 'due', 'priority']);
    expect(myTableColumns(null)).toEqual(['project', 'status', 'due', 'priority']);
  });

  it('keeps the fixed order, and leaves out custom fields and unknown columns', () => {
    expect(myTableColumns(['tags', 'field-cost', 'later', 'project'])).toEqual(['project', 'tags']);
    expect(myTableColumns([])).toEqual([]);
    expect(MY_TABLE_COLUMNS.some((c) => c.startsWith('field-'))).toBe(false);
  });
});

describe('sort', () => {
  const names = { a: 'Attic', b: 'balcony' };
  const tasks = [
    makeTask({ id: '1', projectId: 'b', title: 'paint', dueAt: ts(3 * DAY), priority: 'low' }),
    makeTask({ id: '2', projectId: 'gone', title: 'Clean', dueAt: null, priority: 'urgent' }),
    makeTask({ id: '3', projectId: 'a', title: 'Order', dueAt: ts(DAY), createdAt: ts(5) }),
    makeTask({ id: '4', projectId: 'a', title: 'arrange', dueAt: ts(3 * DAY), updatedAt: ts(5) }),
  ];
  const ids = (sort: Parameters<typeof sortTable>[1]) =>
    sortTable(tasks, sort, names)
      .map((t) => t.id)
      .join('');

  it('sorts by every column, both ways, with empty values last', () => {
    expect(ids({ sort: 'dueAt', direction: 'asc' })).toBe('3142');
    expect(ids({ sort: 'dueAt', direction: 'desc' })).toBe('1432');
    expect(ids({ sort: 'project', direction: 'asc' })).toBe('3412');
    expect(ids({ sort: 'project', direction: 'desc' })).toBe('1342');
    expect(ids({ sort: 'title', direction: 'asc' })).toBe('4231');
    // As in a project: from none up to urgent.
    expect(ids({ sort: 'priority', direction: 'asc' })).toBe('3412');
    expect(ids({ sort: 'createdAt', direction: 'asc' })[0]).toBe('3');
    expect(ids({ sort: 'updatedAt', direction: 'asc' })[0]).toBe('4');
  });

  it('turns with a second tap on the header; some headers do not sort', () => {
    const once = nextTableSort(DEFAULT_TABLE_SORT, 'project')!;
    expect(once).toEqual({ sort: 'project', direction: 'asc' });
    const twice = nextTableSort(once, 'project')!;
    expect(twice).toEqual({ sort: 'project', direction: 'desc' });
    expect(nextTableSort(twice, 'project')).toEqual(once);
    expect(nextTableSort(once, 'task')).toEqual({ sort: 'title', direction: 'asc' });
    expect(nextTableSort(once, 'status')).toBeNull();
  });

  it('is the due date when nothing, or something unknown, is stored', () => {
    expect(myTableSort(undefined)).toEqual(DEFAULT_TABLE_SORT);
    expect(myTableSort({ sort: 'field:x', direction: 'desc' })).toEqual(DEFAULT_TABLE_SORT);
    expect(myTableSort({ sort: 'title', direction: 'desc' })).toEqual({
      sort: 'title',
      direction: 'desc',
    });
  });
});

describe('rows to draw', () => {
  const rowHeight = 49;
  const viewport = 600;

  it('always covers the screen, with at most a few screens of rows', () => {
    const count = 500;
    for (let offset = 0; offset <= count * rowHeight - viewport; offset += 37) {
      const { start, end } = rowWindow({
        top: topRow(offset, rowHeight),
        viewport,
        rowHeight,
        count,
      });
      expect(start * rowHeight).toBeLessThanOrEqual(offset);
      expect(end * rowHeight).toBeGreaterThanOrEqual(offset + viewport);
      expect(end - start).toBeLessThanOrEqual(45);
    }
  });

  it('shows the last rows when the list got shorter, and all of a short list', () => {
    const top = topRow(400 * rowHeight, rowHeight);
    expect(rowWindow({ top, viewport, rowHeight, count: 60 }).end).toBe(60);
    expect(rowWindow({ top, viewport, rowHeight, count: 5 })).toEqual({ start: 0, end: 5 });
    expect(topRow(-80, rowHeight)).toBe(0);
  });
});
