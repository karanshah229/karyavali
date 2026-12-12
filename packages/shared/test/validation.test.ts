import { describe, expect, it } from 'vitest';
import {
  canAddSubtask,
  canChangeColumnCategory,
  canDeleteColumn,
  ContractError,
  defaultColumns,
  deriveProjectKey,
  ensure,
  firstColumnOf,
  MAX_UI_TASK_DEPTH,
  sortColumns,
  taskDepth,
  uniqueProjectKey,
  validateChecklistText,
  validateColumns,
  validateProjectDescription,
  validateProjectKey,
  validateProjectName,
  validateStatusName,
  validateTagName,
  validateTaskDescription,
  validateTaskTitle,
  type Column,
} from '../src/index';

describe('text validators', () => {
  it('project name: required, max 40 after trimming', () => {
    expect(validateProjectName('Home')).toBeNull();
    expect(validateProjectName('  ')).toBe('required');
    expect(validateProjectName(undefined)).toBe('required');
    expect(validateProjectName('x'.repeat(41))).toBe('too_long');
    expect(validateProjectName(` ${'x'.repeat(40)} `)).toBeNull();
  });
  it('optional texts accept null/undefined, reject non-strings', () => {
    expect(validateProjectDescription(null)).toBeNull();
    expect(validateProjectDescription(undefined)).toBeNull();
    expect(validateProjectDescription(5)).toBe('invalid');
    expect(validateProjectDescription('x'.repeat(281))).toBe('too_long');
    expect(validateTaskDescription('x'.repeat(10_000))).toBeNull();
    expect(validateTaskDescription('x'.repeat(10_001))).toBe('too_long');
  });
  it('task title: 1–500, no newlines', () => {
    expect(validateTaskTitle('Buy milk')).toBeNull();
    expect(validateTaskTitle('')).toBe('required');
    expect(validateTaskTitle('a\nb')).toBe('newline');
    expect(validateTaskTitle('x'.repeat(501))).toBe('too_long');
  });
  it('status, tag and checklist names', () => {
    expect(validateStatusName('Doing')).toBeNull();
    expect(validateStatusName('x'.repeat(25))).toBe('too_long');
    expect(validateTagName('')).toBe('required');
    expect(validateChecklistText('Call shop')).toBeNull();
    expect(validateChecklistText('x'.repeat(501))).toBe('too_long');
  });
});

describe('project key', () => {
  it('2–5 chars, A–Z/0–9, starts with a letter, unique among mine', () => {
    expect(validateProjectKey('HOME')).toBeNull();
    expect(validateProjectKey('ME')).toBeNull();
    expect(validateProjectKey('')).toBe('required');
    expect(validateProjectKey('H')).toBe('key_length');
    expect(validateProjectKey('HOMESS')).toBe('key_length');
    expect(validateProjectKey('1HOME')).toBe('key_format');
    expect(validateProjectKey('home')).toBe('key_format');
    expect(validateProjectKey('HO-M')).toBe('key_format');
    expect(validateProjectKey('HOME', ['ME', 'HOME'])).toBe('key_taken');
  });
  it('derives a key from the name', () => {
    expect(deriveProjectKey('Home setup')).toBe('HS');
    expect(deriveProjectKey('Home')).toBe('HOME');
    expect(deriveProjectKey('Groceries')).toBe('GROCE');
    expect(deriveProjectKey('Trip to Goa 2027')).toBe('TTG2');
    expect(deriveProjectKey('Café')).toBe('CAFE');
    expect(deriveProjectKey('2027 plan')).toBe('PLAN');
    expect(deriveProjectKey('a b')).toBe('AB');
    expect(deriveProjectKey('!!')).toBe('');
    expect(deriveProjectKey('X')).toBe('');
    for (const name of ['Home setup', 'Trip to Goa 2027', 'Groceries'])
      expect(validateProjectKey(deriveProjectKey(name))).toBeNull();
  });
  it('unique project key: derived, falls back to PR, numbered when in use (D9)', () => {
    expect(uniqueProjectKey('Home setup')).toBe('HS');
    expect(uniqueProjectKey('!!')).toBe('PR');
    expect(uniqueProjectKey('X', ['PR'])).toBe('PR2');
    expect(uniqueProjectKey('Home setup', ['HS'])).toBe('HS2');
    expect(uniqueProjectKey('Home setup', ['HS', 'HS2'])).toBe('HS3');
    expect(uniqueProjectKey('Groceries', ['GROCE'])).toBe('GROC2');
    const taken = ['GROCE', ...Array.from({ length: 8 }, (_, i) => `GROC${i + 2}`)];
    expect(uniqueProjectKey('Groceries', taken)).toBe('GRO10');
    for (const [name, inUse] of [
      ['Home', ['HOME']],
      ['a b', ['AB', 'AB2']],
    ] as const)
      expect(validateProjectKey(uniqueProjectKey(name, inUse), inUse)).toBeNull();
  });
});

describe('statuses', () => {
  const cols = defaultColumns();
  it('defaults are valid', () => {
    expect(validateColumns(cols)).toBeNull();
  });
  it('needs a Not started and a Done status', () => {
    expect(validateColumns(cols.filter((c) => c.category !== 'open'))).toBe('no_open_status');
    expect(validateColumns(cols.filter((c) => c.category !== 'done'))).toBe('no_done_status');
  });
  it('rejects duplicates, bad names and categories, too many', () => {
    expect(validateColumns([...cols, { ...cols[0]! }])).toBe('duplicate_id');
    expect(validateColumns([...cols, { ...cols[0]!, id: 'x', name: '' }])).toBe('required');
    expect(validateColumns([{ ...cols[0]!, id: '' }, ...cols.slice(1)])).toBe('invalid');
    expect(
      validateColumns([...cols, { ...cols[0]!, id: 'x', category: 'blocked' as 'open' }]),
    ).toBe('invalid_category');
    const many: Column[] = Array.from({ length: 31 }, (_, i) => ({
      id: `c${i}`,
      name: `C${i}`,
      category: i === 0 ? 'open' : 'done',
      order: `a${i}`,
    }));
    expect(validateColumns(many)).toBe('too_many');
  });
  it('cannot delete or retype the last of its type', () => {
    expect(canDeleteColumn(cols, 'doing')).toBeNull();
    expect(canDeleteColumn(cols, 'todo')).toBe('last_of_category');
    expect(canDeleteColumn(cols, 'done')).toBe('last_of_category');
    expect(canDeleteColumn(cols, 'nope')).toBe('unknown_column');
    expect(canChangeColumnCategory(cols, 'doing', 'done')).toBeNull();
    expect(canChangeColumnCategory(cols, 'done', 'open')).toBe('last_of_category');
    expect(canChangeColumnCategory(cols, 'nope', 'open')).toBe('unknown_column');
    expect(canChangeColumnCategory(cols, 'doing', 'x' as 'open')).toBe('invalid_category');
  });
  it('sorts and finds first of a type', () => {
    const shuffled = [cols[2]!, cols[0]!, cols[1]!];
    expect(sortColumns(shuffled).map((c) => c.id)).toEqual(['todo', 'doing', 'done']);
    expect(firstColumnOf(shuffled, 'done')?.id).toBe('done');
    expect(firstColumnOf([cols[0]!], 'done')).toBeUndefined();
  });
});

describe('subtask depth', () => {
  it('UI allows 3 levels', () => {
    expect(MAX_UI_TASK_DEPTH).toBe(3);
    expect(taskDepth(undefined)).toBe(1);
    expect(taskDepth(['a', 'b'])).toBe(3);
    expect(canAddSubtask([])).toBe(true);
    expect(canAddSubtask(['a'])).toBe(true);
    expect(canAddSubtask(['a', 'b'])).toBe(false);
    expect(canAddSubtask(null)).toBe(true);
  });
});

describe('ensure', () => {
  it('throws a ContractError with code and field', () => {
    expect(() => {
      ensure(null, 'x');
    }).not.toThrow();
    try {
      ensure('too_long', 'title');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ContractError);
      expect((e as ContractError).code).toBe('too_long');
      expect((e as ContractError).field).toBe('title');
    }
  });
});
