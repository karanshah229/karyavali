import { describe, expect, it } from 'vitest';
import { planInherited } from '../../src/tasks/inherited-backfill';

const doc = (id: string, data: Record<string, unknown>) =>
  ({ id, ref: { id }, get: (k: string) => data[k] }) as never;
const plan = (...docs: never[]) =>
  planInherited(docs).map((p) => [p.ref.id, p.want, p.right] as const);

describe('KD-77 backfill plan', () => {
  it('collects the people of every level, parents first', () => {
    expect(
      plan(
        doc('g', { parentId: 's', assigneeIds: ['own'] }),
        doc('s', { parentId: 'r', assigneeIds: ['bob'], inheritedIds: ['amy'] }),
        doc('r', { parentId: null, assigneeIds: ['amy'] }),
        doc('empty', { parentId: 'lone' }),
        doc('lone', { parentId: null }),
        doc('old', { parentId: 'lone', inheritedIds: ['amy'] }),
      ),
    ).toEqual([
      ['s', ['amy'], true],
      ['empty', [], true],
      ['old', [], false],
      ['g', ['amy', 'bob'], false],
    ]);
  });

  it('leaves Linked tasks and moved tasks alone; a missing parent and a loop end', () => {
    expect(
      plan(
        doc('link', { parentId: 'r', kind: 'mirror' }),
        doc('gone', { parentId: 'r', movedTo: { projectId: 'x' } }),
        doc('r', { parentId: null, assigneeIds: ['amy'] }),
        doc('orphan', { parentId: 'nowhere' }),
      ),
    ).toEqual([['orphan', [], true]]);
    expect(
      plan(
        doc('a', { parentId: 'b', assigneeIds: ['amy'] }),
        doc('b', { parentId: 'a', assigneeIds: ['bob'] }),
      ),
    ).toHaveLength(2);
  });
});
