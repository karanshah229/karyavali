import { describe, expect, it } from 'vitest';
import {
  completionProgress,
  defaultCompletionMode,
  isTaskComplete,
  markDone,
  markNotDone,
} from '../src/completion';
import type { Completion } from '../src/types';

const c = (mode: 'any' | 'all', ...done: string[]): Completion<number> => ({
  mode,
  doneBy: Object.fromEntries(done.map((id) => [id, 1])),
});

describe('isTaskComplete', () => {
  it('is false when nobody is done', () => {
    expect(isTaskComplete(c('any'), ['a', 'b'])).toBe(false);
    expect(isTaskComplete(c('all'), ['a', 'b'])).toBe(false);
    expect(isTaskComplete(c('all'), [])).toBe(false);
  });

  it('any: first completion finishes the task', () => {
    expect(isTaskComplete(c('any', 'b'), ['a', 'b'])).toBe(true);
  });

  it('all: needs every assignee', () => {
    expect(isTaskComplete(c('all', 'a'), ['a', 'b'])).toBe(false);
    expect(isTaskComplete(c('all', 'a', 'b'), ['a', 'b'])).toBe(true);
  });

  it('all: former assignees in doneBy do not count', () => {
    expect(isTaskComplete(c('all', 'a', 'x'), ['a', 'b'])).toBe(false);
    expect(isTaskComplete(c('all', 'a', 'b', 'x'), ['a', 'b'])).toBe(true);
  });

  it('no assignees: anyone completing finishes it', () => {
    expect(isTaskComplete(c('all', 'z'), [])).toBe(true);
    expect(isTaskComplete(c('any', 'z'), [])).toBe(true);
  });

  it('tolerates a missing doneBy map', () => {
    expect(
      isTaskComplete({ mode: 'any', doneBy: undefined as unknown as Record<string, number> }, [
        'a',
      ]),
    ).toBe(false);
  });
});

describe('completionProgress', () => {
  it('counts unique current assignees', () => {
    expect(completionProgress(c('all', 'a', 'x'), ['a', 'b', 'b'])).toEqual({ done: 1, total: 2 });
    expect(
      completionProgress({ doneBy: undefined as unknown as Record<string, number> }, []),
    ).toEqual({ done: 0, total: 0 });
  });
});

describe('markDone / markNotDone', () => {
  it('adds and removes without mutating', () => {
    const start = c('all', 'a');
    const done = markDone(start, 'b', 5);
    expect(done.doneBy).toEqual({ a: 1, b: 5 });
    expect(start.doneBy).toEqual({ a: 1 });
    const undone = markNotDone(done, 'a');
    expect(undone.doneBy).toEqual({ b: 5 });
    expect(done.doneBy).toEqual({ a: 1, b: 5 });
    expect(undone.mode).toBe('all');
  });
});

describe('defaultCompletionMode', () => {
  it('defaults to any', () => {
    expect(defaultCompletionMode(undefined)).toBe('any');
    expect(defaultCompletionMode(null)).toBe('any');
    expect(defaultCompletionMode('any')).toBe('any');
    expect(defaultCompletionMode('all')).toBe('all');
  });
});
