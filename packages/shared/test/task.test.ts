import { describe, expect, it } from 'vitest';
import {
  computeResponsibleIds,
  isMyTask,
  defaultColumns,
  isValidOrderKey,
  personalProjectId,
  PERSONAL_PROJECT_KEY,
  USER_OWNED_SUBCOLLECTIONS,
} from '../src/index';

describe('isMyTask (KD-99)', () => {
  it('is assigned to me, or in my Personal project with nobody assigned', () => {
    expect(isMyTask({ projectId: 'p', assigneeIds: ['a', 'me'] }, 'me')).toBe(true);
    expect(isMyTask({ projectId: 'p', assigneeIds: [] }, 'me')).toBe(false);
    expect(isMyTask({ projectId: 'personal_me' }, 'me')).toBe(true);
    expect(isMyTask({ projectId: 'personal_me', assigneeIds: ['a'] }, 'me')).toBe(false);
    expect(isMyTask({ projectId: 'personal_a', assigneeIds: [] }, 'me')).toBe(false);
    expect(isMyTask({ projectId: 'personal_me' }, null)).toBe(false);
  });
});

describe('computeResponsibleIds', () => {
  it('uses assignees when there are any (deduplicated)', () => {
    expect(computeResponsibleIds(['a', 'b', 'a'], 'c')).toEqual(['a', 'b']);
  });
  it('falls back to the creator when unassigned', () => {
    expect(computeResponsibleIds([], 'c')).toEqual(['c']);
    expect(computeResponsibleIds(undefined, 'c')).toEqual(['c']);
    expect(computeResponsibleIds(['', 5 as unknown as string], 'c')).toEqual(['c']);
  });
  it('is empty with neither', () => {
    expect(computeResponsibleIds(null, null)).toEqual([]);
  });
});

describe('defaultColumns', () => {
  it('gives To do / In progress / Done in order with one per category', () => {
    const cols = defaultColumns();
    expect(cols.map((c) => c.name)).toEqual(['To do', 'In progress', 'Done']);
    expect(cols.map((c) => c.category)).toEqual(['open', 'in_progress', 'done']);
    expect(cols.every((c) => isValidOrderKey(c.order))).toBe(true);
    expect(cols[0]!.order < cols[1]!.order && cols[1]!.order < cols[2]!.order).toBe(true);
  });
});

describe('personal project', () => {
  it('has a deterministic id and key ME', () => {
    expect(personalProjectId('p1')).toBe('personal_p1');
    expect(PERSONAL_PROJECT_KEY).toBe('ME');
    expect(USER_OWNED_SUBCOLLECTIONS).toContain('contacts');
  });
});
