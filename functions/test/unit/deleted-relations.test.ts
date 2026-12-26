import { describe, expect, it } from 'vitest';
import { planPair, type Side } from '../../src/collab/deleted-relations';
import { planDeletedRelations } from '../../src/collab/deleted-relations-backfill';

const run = (a: Side, b: Side) => {
  const [x, y] = planPair(a, b);
  return [
    { ...a, ...x },
    { ...b, ...y },
  ] as [Side, Side];
};
const live = (): Side => ({ deleted: false, live: true, hides: false });
/** Deletes or restores both sides in the given order; the relation is put right after each. */
const steps = (...changes: ['a' | 'b', boolean][]) => {
  let pair: [Side, Side] = [live(), live()];
  for (const [side, deleted] of changes) {
    pair = [{ ...pair[0] }, { ...pair[1] }];
    pair[side === 'a' ? 0 : 1].deleted = deleted;
    pair = run(...pair);
    expect(run(...pair), 'settled').toEqual(pair);
  }
  return pair;
};

describe('a relation follows its tasks (KD-85)', () => {
  it('is off on the other task while one is deleted', () => {
    expect(steps(['a', true])).toEqual([
      { deleted: true, live: true, hides: true },
      { deleted: false, live: false, hides: false },
    ]);
    expect(steps(['a', true], ['a', false])).toEqual([live(), live()]);
  });

  it('comes back in whatever order both are restored', () => {
    for (const first of ['a', 'b'] as const)
      for (const back of ['a', 'b'] as const) {
        const other = (s: 'a' | 'b') => (s === 'a' ? 'b' : 'a');
        const half = steps([first, true], [other(first), true], [back, false]);
        // The restored one doesn't show the one that is still deleted.
        expect(half[back === 'a' ? 0 : 1].live).toBe(false);
        expect(
          steps([first, true], [other(first), true], [back, false], [other(back), false]),
        ).toEqual([live(), live()]);
      }
  });

  it('leaves a removed relation, and one half way, alone', () => {
    const off: Side = { deleted: true, live: false, hides: false };
    expect(run(off, { ...off, deleted: false })).toEqual([off, { ...off, deleted: false }]);
    const half: [Side, Side] = [
      { ...live(), deleted: true },
      { ...off, deleted: false },
    ];
    expect(run(...half)).toEqual(half);
  });
});

describe('the clean-up plan (KD-85)', () => {
  const link = (otherTaskId: string, o = {}) => ({
    otherProjectId: 'P',
    otherTaskId,
    deletedAt: null,
    ...o,
  });
  it('finds each pair once, and relations to a task that is not there', () => {
    const tasks = new Map<string, Record<string, unknown>>([
      ['P/a', { deletedAt: null }],
      ['P/bin', { deletedAt: 1 }],
      ['P/ok', { deletedAt: null }],
      ['P/moved', { deletedAt: 1, movedTo: { projectId: 'Q' } }],
    ]);
    const links = new Map<string, Record<string, unknown>>([
      ['P/a/P__bin', link('bin')],
      ['P/bin/P__a', link('a')],
      ['P/a/P__ok', link('ok')],
      ['P/ok/P__a', link('a')],
      ['P/a/P__never', link('never')],
      ['P/a/P__moved', link('moved')],
      ['P/moved/P__a', link('a')],
      ['P/ok/P__bin', link('bin', { deletedAt: 1 })],
      ['P/bin/P__ok', link('ok', { deletedAt: 1 })],
    ]);
    const ref = (taskId: string) => ({ projectId: 'P', taskId });
    expect(planDeletedRelations(tasks, links)).toEqual({
      settle: [[ref('a'), ref('bin')]],
      orphans: [[ref('never'), ref('a')]],
    });
  });
});
