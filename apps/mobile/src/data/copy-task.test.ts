import type { FieldDef } from '@karyavali/shared';

import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { copyTask, type CopyRequest } from './m3-board';

import type { ProjectDoc } from './types';

const mockSet = jest.fn();
let mockId = 0;
jest.mock('@react-native-firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => path,
  doc: (_db: unknown, path?: string) => path ?? { id: `new${++mockId}` },
  serverTimestamp: () => 'now',
  // Offline: the server never answers, and the copy is there all the same.
  writeBatch: () => ({ set: mockSet, commit: () => new Promise(() => {}) }),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@/lib/firebase/callables', () => ({}));

const field = (name: string, type: FieldDef['type'], options: FieldDef['options'] = []) =>
  ({
    name,
    type,
    options,
    order: 'a0',
    createdAt: null,
    deletedAt: null,
  }) as unknown as NonNullable<ProjectDoc['fieldDefs']>[string];

const home = makeProject({
  fieldDefs: {
    cost: field('Cost', 'number'),
    room: field('Room', 'select', [
      { id: 'k', name: 'Kitchen' },
      { id: 'b', name: 'Bath' },
    ]),
    paid: field('Paid', 'yesno'),
  },
});
const work = makeProject({
  id: 'work',
  name: 'Work',
  fieldDefs: {
    price: field('cost', 'number'),
    place: field('Room', 'select', [{ id: 'x', name: 'kitchen' }]),
  },
});
const task = makeTask({
  id: 't',
  projectId: 'home',
  fields: { cost: 12, room: 'k', paid: false },
});
const sub = makeTask({
  id: 's',
  projectId: 'home',
  parentId: 't',
  ancestorIds: ['t'],
  fields: { cost: 0, room: 'b' },
});

const copy = (patch: Partial<CopyRequest> = {}) => {
  copyTask({
    original: task,
    originalProject: home,
    target: home,
    title: 'Copy',
    includeSubtasks: true,
    includeChecklist: true,
    includeAssignees: false,
    subtasks: [sub],
    ...patch,
  });
  return mockSet.mock.calls.map(([, data]) => (data as { fields?: unknown }).fields);
};

describe('copyTask keeps field values (KD-65)', () => {
  beforeEach(() => {
    mockSet.mockReset();
    useAuthStore.setState({ pid: 'me' });
  });

  it('all of them in the same project, for the task and its subtasks', () => {
    expect(copy()).toEqual([task.fields, sub.fields]);
  });

  it('in another project those it has too, options by name', () => {
    expect(copy({ target: work })).toEqual([{ price: 12, place: 'x' }, { price: 0 }]);
  });

  it('none in a project without fields', () => {
    expect(copy({ target: makeProject({ id: 'plain' }) })).toEqual([undefined, undefined]);
  });
});
