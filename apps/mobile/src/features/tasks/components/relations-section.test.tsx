import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { RelationDoc } from '@/data/collab-mappers';
import type { TaskDoc } from '@/data/types';

import { RelationsSection } from './relations-section';
import { makeProject, makeTask } from '../__fixtures__/tasks';
import { CS } from '../collab-strings';

const mockTasks: Record<string, Partial<TaskDoc> | null> = {};
let mockRefresh: () => void = () => undefined;
jest.mock('@/data', () => ({
  useOtherTask: (_: string, id: string) => {
    const { useEffect, useReducer } = jest.requireActual<typeof React>('react');
    const [, refresh] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
      const before = mockRefresh;
      mockRefresh = () => {
        before();
        refresh();
      };
    }, []);
    const data = mockTasks[id] ?? null;
    return { data, loading: false, missing: data === null, error: null };
  },
  useProjectCard: () => ({ data: null, loading: false, missing: true, error: null }),
  projectCardAsProject: jest.fn(),
}));
jest.mock('@/components/ui/action-sheet', () => ({ ActionSheet: () => null }));
jest.mock('@/components/ui/confirm-dialog', () => ({
  useConfirm: () => ({ confirm: jest.fn(), element: null }),
}));

const task = makeTask({ id: 'mine' });
const relation = (type: RelationDoc['type'], otherTaskId: string) =>
  ({
    id: `${task.projectId}__${otherTaskId}`,
    type,
    otherProjectId: task.projectId,
    otherTaskId,
    deletedAt: null,
  }) as RelationDoc;
const show = (relations: RelationDoc[]) =>
  render(
    <RelationsSection
      task={task}
      project={makeProject()}
      relations={relations}
      canEdit
      highlight={null}
      onOpen={jest.fn()}
      onRemove={jest.fn()}
      onAdd={jest.fn()}
      onResolve={jest.fn()}
    />,
  );
const deletedAt = { toMillis: () => 1 } as TaskDoc['deletedAt'];

beforeEach(() => {
  mockRefresh = () => undefined;
  mockTasks.copy = makeTask({ id: 'copy', title: 'The copy' });
  mockTasks.wall = makeTask({ id: 'wall', title: 'Paint wall' });
  mockTasks.secret = null;
});

it('leaves out a deleted task and its heading; one that can not be seen keeps its line (KD-85)', async () => {
  mockTasks.copy = makeTask({ id: 'copy', title: 'The copy', deletedAt });
  await show([
    relation('cloned_by', 'copy'),
    relation('relates_to', 'wall'),
    relation('blocked_by', 'secret'),
  ]);
  expect(screen.getByText('Paint wall')).toBeVisible();
  expect(screen.getAllByText(CS.relations.hidden)).toHaveLength(1);
  expect(screen.queryByText('The copy')).toBeNull();
  expect(screen.getByText(CS.relations.groups.relates_to)).toBeTruthy();
  const heading = screen.getByText(CS.relations.groups.cloned_by, { includeHiddenElements: true });
  expect(heading.parent?.props.className).toContain('hidden');
});

it('shows no section when all are deleted, and the row again after a restore (KD-85)', async () => {
  mockTasks.copy = makeTask({ id: 'copy', title: 'The copy', deletedAt });
  const { toJSON } = await show([relation('cloned_by', 'copy')]);
  const hidden = () => (toJSON() as unknown as { props: { className?: string } }).props.className;
  expect(hidden()).toContain('hidden');
  expect(screen.queryByText(CS.relations.hidden)).toBeNull();
  mockTasks.copy = makeTask({ id: 'copy', title: 'The copy' });
  await act(async () => mockRefresh());
  expect(screen.getByText('The copy')).toBeTruthy();
  expect(hidden() ?? '').not.toContain('hidden');
});
