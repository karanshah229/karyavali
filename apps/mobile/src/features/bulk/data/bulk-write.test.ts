import { toast } from '@/components/ui/toast';
import type { TaskDoc } from '@/data/types';
import { useLocalChanges } from '@/features/history/stores/local-changes';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { bulkOrders, resultText, startBulkChange, type BulkTask } from './bulk-write';

type Update = { path: string; patch: Record<string, unknown> };
const mockCommitted: Update[][] = [];
const mockSet = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockUpdate = jest.fn((..._a: unknown[]) => Promise.resolve());
/** Refuses a batch: like the rules, all of it. */
let mockRefuse: (batch: Update[]) => boolean = () => false;
let mockDocs: Record<string, unknown> = {};

const mockGuard = jest.fn();
jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db: unknown, path: string) => path,
  serverTimestamp: () => 'now',
  Timestamp: { fromMillis: (ms: number) => ({ at: ms }) },
  arrayUnion: (...ids: string[]) => ({ add: ids }),
  arrayRemove: (...ids: string[]) => ({ remove: ids }),
  setDoc: (...a: unknown[]) => mockSet(...a),
  updateDoc: (...a: unknown[]) => mockUpdate(...a),
  getDoc: (path: string) => Promise.resolve({ data: () => mockDocs[path] }),
  writeBatch: () => {
    const batch: Update[] = [];
    return {
      update: (path: string, patch: Record<string, unknown>) => batch.push({ path, patch }),
      commit: () => {
        if (mockRefuse(batch)) return Promise.reject(new Error('permission-denied'));
        mockCommitted.push(batch);
        return Promise.resolve();
      },
    };
  },
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@/data/local-save', () => ({ guardUntilSaved: () => mockGuard() }));
jest.mock('@/data/mutations', () => ({ newId: () => 'bulk1' }));
jest.mock('@/data/members', () => ({
  roleOf: (pid: string, p: { ownerId?: string } | null, m: { role?: string } | null) =>
    p?.ownerId === pid ? 'owner' : (m?.role ?? null),
}));
jest.mock('@/components/ui/toast', () => ({
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));

const shown = toast as unknown as jest.Mock;
const lastToast = () => shown.mock.calls.at(-1) as [string, { action?: { onClick(): void } }];
const project = makeProject();
const item = (id: string, patch: Partial<TaskDoc> = {}): BulkTask => ({
  task: makeTask({ id, ...patch }),
  project,
  role: 'owner',
});
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const written = () => mockCommitted.flat().map((u) => u.path);

beforeEach(() => {
  jest.clearAllMocks();
  mockCommitted.length = 0;
  mockRefuse = () => false;
  mockDocs = {};
  useAuthStore.setState({ pid: 'me' });
  useLocalChanges.getState().reset();
});

function start(items: BulkTask[], extra: Partial<Parameters<typeof startBulkChange>[0]> = {}) {
  startBulkChange({
    action: 'complete',
    items,
    skipped: 0,
    tasksIn: () => items.map((i) => i.task),
    ...extra,
  });
}

describe('startBulkChange', () => {
  it('writes the record first, then every task with its id, and says so at once', async () => {
    start([item('a'), item('b')], { skipped: 2 });
    expect(mockSet).toHaveBeenCalledWith(
      'people/me/bulkChanges/bulk1',
      expect.objectContaining({ action: 'complete', expected: 2, state: 'open' }),
    );
    // Before any answer from the server (offline there is none).
    expect(lastToast()[0]).toBe('Changed 2 tasks · 2 skipped');
    await flush();
    expect(mockCommitted).toHaveLength(1);
    expect(mockCommitted[0]?.map((u) => u.patch)).toEqual([
      expect.objectContaining({ bulkId: 'bulk1', columnId: 'done' }),
      expect.objectContaining({ bulkId: 'bulk1', columnId: 'done' }),
    ]);
    expect(Object.keys(useLocalChanges.getState().byTask).sort()).toEqual(['home/a', 'home/b']);
  });

  it('splits by project and in groups of 100, with progress above 100', async () => {
    const many = Array.from({ length: 230 }, (_, i) => item(`t${i}`));
    start([...many, item('x', { projectId: 'other' })]);
    // The browser asks before leaving until the record and each of the 4 groups is stored (KD-70).
    expect(mockGuard).toHaveBeenCalledTimes(5);
    expect(lastToast()[0]).toBe('Saving 0 of 231 tasks');
    await flush();
    expect(mockCommitted.map((b) => b.length).sort((a, b) => a - b)).toEqual([1, 30, 100, 100]);
    expect(lastToast()[0]).toBe('Changed 231 tasks');
  });

  it('checks a refused group again, writes what is still allowed and reports the rest', async () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => item(id));
    // "b" was deleted by someone else meanwhile.
    mockRefuse = (batch) => batch.some((u) => u.path.endsWith('/b'));
    mockDocs = Object.fromEntries(
      ['a', 'c', 'd'].map((id) => [`projects/home/tasks/${id}`, { ...makeTask({ id }) }]),
    );
    mockDocs['projects/home'] = { ...project };
    const onTryAgain = jest.fn();
    start(items, { onTryAgain });
    await flush();
    expect(written().sort()).toEqual(['a', 'c', 'd'].map((id) => `projects/home/tasks/${id}`));
    expect(mockUpdate).toHaveBeenLastCalledWith('people/me/bulkChanges/bulk1', {
      expected: 3,
      updatedAt: 'now',
    });
    expect(lastToast()[0]).toBe("Changed 3 tasks. 1 couldn't be changed.");
    expect(useLocalChanges.getState().byTask['home/b']).toBeUndefined();
    lastToast()[1].action?.onClick();
    expect(onTryAgain).toHaveBeenCalledWith(['home/b']);
  });

  it('halves a group that is refused twice, so one bad task does not hold back the others', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    mockRefuse = (batch) => batch.some((u) => u.path.endsWith('/d'));
    mockDocs = Object.fromEntries(
      ids.map((id) => [`projects/home/tasks/${id}`, { ...makeTask({ id }) }]),
    );
    mockDocs['projects/home'] = { ...project };
    start(ids.map((id) => item(id)));
    await flush();
    expect(written().sort()).toEqual(['a', 'b', 'c', 'e'].map((id) => `projects/home/tasks/${id}`));
    expect(lastToast()[0]).toBe("Changed 4 tasks. 1 couldn't be changed.");
  });

  it('counts a task someone else already completed as done, not as failed', async () => {
    let first = true;
    mockRefuse = () => first && !(first = false);
    mockDocs = {
      'projects/home/tasks/a': { ...makeTask({ id: 'a' }) },
      'projects/home/tasks/b': {
        ...makeTask({ id: 'b', columnId: 'done', statusCategory: 'done' }),
      },
      'projects/home': { ...project },
    };
    start([item('a'), item('b')]);
    await flush();
    expect(written()).toEqual(['projects/home/tasks/a']);
    expect(lastToast()[0]).toBe('Changed 2 tasks');
  });
});

describe('Archive, Delete and Restore', () => {
  const gone = { deletedAt: { toMillis: () => 1 } } as unknown as Partial<TaskDoc>;
  const docOf = (id: string, patch: Partial<TaskDoc> = {}) => ({
    [`projects/home/tasks/${id}`]: { ...makeTask({ id, ...patch }) },
  });

  it('Assign adds to the people there; History has one entry for each new person', async () => {
    start([item('a', { assigneeIds: ['kim'] })], { action: 'assign', personIds: ['kim', 'asha'] });
    await flush();
    expect(mockCommitted[0]?.[0]?.patch).toMatchObject({
      bulkId: 'bulk1',
      assigneeIds: { add: ['kim', 'asha'] },
      responsibleIds: { add: ['kim', 'asha'] },
    });
    expect(useLocalChanges.getState().byTask['home/a']).toEqual([
      expect.objectContaining({ type: 'assignee_added', new: 'asha' }),
    ]);
  });

  it('Unassign me is my own removal in History', async () => {
    start([item('a', { assigneeIds: ['me', 'kim'] })], { action: 'unassign_me' });
    await flush();
    expect(mockCommitted[0]?.[0]?.patch).toMatchObject({ assigneeIds: ['kim'] });
    expect(useLocalChanges.getState().byTask['home/a']).toEqual([
      expect.objectContaining({ type: 'assignee_removed', old: 'me', meta: { self: true } }),
    ]);
  });

  it('writes only what the action changes, and History waits to sync', async () => {
    start([item('a'), item('b')], { action: 'archive' });
    await flush();
    expect(mockCommitted[0]?.[0]?.patch).toEqual({
      archived: true,
      bulkId: 'bulk1',
      lastModifiedBy: 'me',
      updatedAt: 'now',
    });
    expect(lastToast()[0]).toBe('Archived 2 tasks');
    expect(useLocalChanges.getState().byTask['home/a']?.[0]?.type).toBe('task_archived');
  });

  it('counts a task someone else deleted meanwhile as deleted', async () => {
    let first = true;
    mockRefuse = () => first && !(first = false);
    mockDocs = { ...docOf('a'), ...docOf('b', gone), 'projects/home': { ...project } };
    start([item('a'), item('b')], { action: 'delete' });
    await flush();
    expect(written()).toEqual(['projects/home/tasks/a']);
    expect(lastToast()[0]).toBe('Deleted 2 tasks');
  });

  it('restores deleted tasks after a refusal, but not one that was moved away', async () => {
    let first = true;
    mockRefuse = () => first && !(first = false);
    const moved = { ...gone, movedTo: { projectId: 'x', taskId: 'c' } };
    mockDocs = { ...docOf('a', gone), ...docOf('c', moved), 'projects/home': { ...project } };
    start([item('a', gone), item('c', gone)], { action: 'restore' });
    await flush();
    expect(written()).toEqual(['projects/home/tasks/a']);
    expect(lastToast()[0]).toBe("Restored 1 task. 1 couldn't be changed.");
  });
});

describe('Due date, Priority and Tags (KD-60)', () => {
  const history = (id: string) => useLocalChanges.getState().byTask[`home/${id}`];
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

  it('moves each date by days; History has the old and the new date', async () => {
    const at = (h: number, day: number) => new Date(2026, 11, day, h, 30).getTime();
    start(
      [
        item('a', { dueAt: noon('2026-12-30') as never, dueDate: '2026-12-30' }),
        item('b', { dueAt: at(17, 28) as never, dueHasTime: true }),
      ],
      { action: 'due', fields: { due: { kind: 'move', days: 2 } } },
    );
    await flush();
    expect(mockCommitted[0]?.map((u) => u.patch)).toEqual([
      expect.objectContaining({
        dueAt: { at: noon('2027-01-01') },
        dueDate: '2027-01-01',
        dueHasTime: false,
        bulkId: 'bulk1',
      }),
      expect.objectContaining({ dueAt: { at: at(17, 30) }, dueDate: null, dueHasTime: true }),
    ]);
    expect(history('a')).toEqual([
      expect.objectContaining({
        field: 'dueAt',
        old: new Date(2026, 11, 30, 12).getTime(),
        new: new Date(2027, 0, 1, 12).getTime(),
        meta: { oldHasTime: false, newHasTime: false },
      }),
    ]);
  });

  it('writes the Priority, and only the added or removed tags', async () => {
    start([item('a')], { action: 'priority', fields: { priority: 'high' } });
    start([item('b', { tagIds: ['x'] })], {
      action: 'tags',
      fields: { tags: { add: ['x', 'y'], remove: [] } },
    });
    await flush();
    expect(mockCommitted.map((b) => b[0]?.patch)).toEqual([
      expect.objectContaining({ priority: 'high', bulkId: 'bulk1' }),
      expect.objectContaining({ tagIds: { add: ['x', 'y'] }, bulkId: 'bulk1' }),
    ]);
    expect(history('a')).toEqual([expect.objectContaining({ field: 'priority', new: 'high' })]);
    expect(history('b')).toEqual([expect.objectContaining({ type: 'tag_added', new: 'y' })]);
    expect(lastToast()[0]).toBe('Changed 1 task');
  });
});

describe('bulkOrders', () => {
  it('puts the tasks after the last one of the Status, in the order given', () => {
    const last = makeTask({ id: 'z', columnId: 'doing', order: 'a5' });
    const items = [item('b'), item('a')];
    const orders = bulkOrders(
      {
        action: 'status',
        columnId: 'doing',
        items,
        tasksIn: () => [last, ...items.map((i) => i.task)],
      },
      'me',
    ).map((w) => w.order);
    expect(orders[0]! > 'a5').toBe(true);
    expect(orders[1]! > orders[0]!).toBe(true);
  });
});

it('resultText uses the singular forms', () => {
  expect(resultText('status', 1, 0, 0)).toBe('Changed 1 task');
  expect(resultText('delete', 1, 0, 0)).toBe('Deleted 1 task');
  expect(resultText('unarchive', 4, 2, 0)).toBe('Restored 4 tasks · 2 skipped');
  expect(resultText('complete', 1140, 3, 100)).toBe(
    "Changed 1,140 tasks. 100 couldn't be changed.",
  );
});
