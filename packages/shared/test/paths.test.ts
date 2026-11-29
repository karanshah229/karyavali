import { describe, expect, it } from 'vitest';
import {
  AUDIT_EVENT_TYPES,
  AUDITED_TASK_FIELDS,
  COL,
  paths,
  shortTaskId,
  STATUS_CATEGORIES,
} from '../src/index';

describe('paths', () => {
  it('builds document paths', () => {
    expect(paths.person('p1')).toBe('people/p1');
    expect(paths.personPublic('p1')).toBe('peoplePublic/p1');
    expect(paths.phoneKey('k')).toBe('phoneKeys/k');
    expect(paths.project('pr')).toBe('projects/pr');
    expect(paths.member('pr', 'p1')).toBe('projects/pr/members/p1');
    expect(paths.task('pr', 't')).toBe('projects/pr/tasks/t');
    expect(paths.comment('pr', 't', 'c')).toBe('projects/pr/tasks/t/comments/c');
    expect(paths.audit('pr', 't', 'e')).toBe('projects/pr/tasks/t/audit/e');
    expect(COL.audit).toBe('audit');
  });
});

describe('shortTaskId', () => {
  it('formats once a number exists', () => {
    expect(shortTaskId('HOME', 12)).toBe('HOME-12');
    expect(shortTaskId('HOME', null)).toBeNull();
    expect(shortTaskId('HOME', undefined)).toBeNull();
    expect(shortTaskId('HOME', 0)).toBeNull();
  });
});

describe('constants', () => {
  it('expose the enums from the data model', () => {
    expect(STATUS_CATEGORIES).toEqual(['open', 'in_progress', 'done']);
    expect(AUDIT_EVENT_TYPES).toContain('status_moved');
    expect(AUDIT_EVENT_TYPES).toContain('comment_deleted');
    expect(AUDITED_TASK_FIELDS).toContain('title');
    expect(AUDITED_TASK_FIELDS).not.toContain('order');
  });
});
