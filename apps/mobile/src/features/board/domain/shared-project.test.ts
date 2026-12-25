import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { sharedSections } from './shared-project';

const { columns } = makeProject();
const ids = (tasks: Parameters<typeof sharedSections>[1]) =>
  sharedSections(columns, tasks, 0).map((s) => [s.column.id, s.tasks.map((t) => t.id)]);

describe('sharedSections (KD-79)', () => {
  it('has only Statuses with tasks, subtasks right after the task above them', () => {
    expect(
      ids([
        makeTask({ id: 'b', order: 'a1' }),
        makeTask({ id: 'a2', order: 'a5', parentId: 'a' }),
        makeTask({ id: 'a1', order: 'a4', parentId: 'a' }),
        makeTask({ id: 'a1x', order: 'a0', parentId: 'a1' }),
        makeTask({ id: 'a', order: 'a0' }),
        makeTask({ id: 'a3', parentId: 'a', columnId: 'done', statusCategory: 'done' }),
      ]),
    ).toEqual([
      ['todo', ['a', 'a1', 'a1x', 'a2', 'b']],
      ['done', ['a3']],
    ]);
  });

  it('keeps a subtask whose parent is not visible, and one in a deleted Status', () => {
    expect(
      ids([
        makeTask({ id: 's', parentId: 'hidden' }),
        makeTask({ id: 'd', order: 'a1', columnId: 'gone', statusCategory: 'in_progress' }),
      ]),
    ).toEqual([
      ['todo', ['s']],
      ['doing', ['d']],
    ]);
  });
});
