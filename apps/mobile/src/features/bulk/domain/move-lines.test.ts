import type { BulkPlan, Tag } from '@karyavali/shared';

import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { bulkMoveLines, moveReason, moveResult } from './move-lines';

import type { BulkTask } from '../data/bulk-write';

const tag = (name: string) => ({ name, color: 'red' }) as unknown as Tag;
const source = makeProject({ tags: { a: tag('Urgent'), b: tag('Shared') }, memberIds: ['me'] });
const target = makeProject({
  id: 'garden',
  name: 'Garden',
  tags: { x: tag('shared') },
  memberIds: ['me'],
});
const columns = [...source.columns].sort((a, b) => (a.order < b.order ? -1 : 1));
const task = (id: string, patch: Partial<TaskDoc> = {}) => makeTask({ id, ...patch });
const plan = (tasks: TaskDoc[], skipped = 0): BulkPlan<BulkTask> => ({
  change: tasks.map((t) => ({ task: t, project: source, role: 'owner' })),
  same: [],
  withParent: [],
  skipped: Array.from({ length: skipped }, () => ({
    item: { task: task('s'), project: source, role: 'owner' as const },
    reason: 'archived' as const,
  })),
  blocked: [],
  forEveryone: [],
  stopsRepeat: [],
});
const lines = (tasks: TaskDoc[], below: TaskDoc[] = [], skipped = 0) =>
  bulkMoveLines({
    plan: plan(tasks, skipped),
    source,
    target,
    tasks: [...tasks, ...below],
    nameOf: (id) => `Name ${id}`,
  });

describe('bulkMoveLines (KD-62)', () => {
  it('asks with the numbers, and says where each Status goes', () => {
    const first = columns[0];
    const r = lines([task('a', { columnId: first?.id }), task('b', { columnId: first?.id })]);
    expect(r.title).toBe('Move 2 tasks to Garden?');
    expect(r.lines).toEqual([`They get new IDs. Status: ${first?.name} → ${first?.name}.`]);
    expect(lines([task('a')], [], 2).title).toBe('Move 1 of 3 tasks to Garden?');
  });

  it('names what is lost, also by subtasks, and who is not in the project', () => {
    const r = lines(
      [task('a', { tagIds: ['a', 'b'], assigneeIds: ['me'] }), task('b', { parentId: 'z' })],
      [task('c', { parentId: 'a', ancestorIds: ['a'], assigneeIds: ['kim'], tagIds: ['a'] })],
    ).lines;
    expect(r.slice(1)).toEqual([
      'Their 1 subtask moves with them.',
      '1 of them will no longer be a subtask.',
      "Tags Garden doesn't have are removed: Urgent.",
      "Name kim isn't in Garden and will keep access to these tasks only.",
    ]);
  });
});

describe('moveResult', () => {
  const job = { done: 247, failed: 0, toProjectName: 'Garden' };
  it('counts, and names up to three tasks that stayed', () => {
    expect(moveResult(job, [])).toEqual({ text: 'Moved 247 tasks to Garden', detail: null });
    const failures = ['One', 'Two', 'Three', 'Four'].map((title) => ({ title, code: 'archived' }));
    expect(moveResult({ ...job, failed: 4 }, failures)).toEqual({
      text: "Moved 247 tasks to Garden. 4 couldn't be moved.",
      detail: 'One: it is archived\nTwo: it is archived\nThree: it is archived\nand 1 more',
    });
  });

  it('has words for a reason of a newer server', () => {
    expect(moveReason('brand_new')).toBe('something went wrong');
  });
});
