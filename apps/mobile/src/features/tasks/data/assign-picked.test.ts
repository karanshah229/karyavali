import { opsForTask, opsByPerson, retryMemberOp, useMemberOps } from '@/data/member-ops';
import type { PickedPerson } from '@/features/members/domain/picker';

import { assignOpKey, assignPicked } from './assign-picked';
import { makeTask } from '../__fixtures__/tasks';

type NetListener = (state: { isConnected: boolean; isInternetReachable: boolean }) => void;
const mockNetListeners: NetListener[] = [];
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (fn: NetListener) => {
      mockNetListeners.push(fn);
      return () => undefined;
    },
  },
}));

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
};
const goOnline = () =>
  mockNetListeners.forEach((fn) => fn({ isConnected: true, isInternetReachable: true }));
const offline = { code: 'functions/unavailable' };

const amit: PickedPerson = {
  key: 'amit',
  personId: 'amit',
  phoneE164: null,
  name: 'Amit',
  avatarUrl: null,
  dormant: false,
  state: 'active',
};
const rajesh: PickedPerson = {
  key: '+919800000001',
  personId: null,
  phoneE164: '+919800000001',
  name: 'Plumber Rajesh',
  avatarUrl: null,
  dormant: true,
  state: null,
};

describe('assignPicked (T10 Done, F2 offline dormant assignee)', () => {
  beforeEach(() => useMemberOps.setState({ ops: {} }));

  it('writes known people at once and queues a number until online', async () => {
    const task = makeTask({ assigneeIds: [] });
    const setAssignees = jest.fn();
    const resolve = jest
      .fn()
      .mockRejectedValueOnce(offline)
      .mockResolvedValueOnce([{ ...rajesh, personId: 'raj', state: 'dormant' }]);
    // Meanwhile someone else was assigned; the queued add keeps them.
    const latestTask = jest.fn().mockResolvedValue(makeTask({ assigneeIds: ['amit', 'neha'] }));

    assignPicked(
      task,
      ['me', 'amit'],
      { selected: [amit, rajesh], added: [amit, rajesh], alsoAddToProject: false },
      { setAssignees, resolve, latestTask },
    );
    await flush();

    expect(setAssignees).toHaveBeenCalledTimes(1);
    expect(setAssignees).toHaveBeenLastCalledWith(task, ['amit'], { addToProject: [] });
    const pending = opsForTask(useMemberOps.getState().ops, task.id);
    expect(pending).toEqual([
      expect.objectContaining({
        key: assignOpKey(task.id, rajesh.key),
        name: 'Plumber Rajesh',
        personId: rajesh.key,
        status: 'pending',
      }),
    ]);
    // Not a member row on J12.
    expect(opsByPerson(useMemberOps.getState().ops, task.projectId).size).toBe(0);

    goOnline();
    await flush();

    expect(setAssignees).toHaveBeenCalledTimes(2);
    expect(setAssignees).toHaveBeenLastCalledWith(
      expect.objectContaining({ assigneeIds: ['amit', 'neha'] }),
      ['amit', 'neha', 'raj'],
      { addToProject: [] },
    );
    expect(opsForTask(useMemberOps.getState().ops, task.id)).toEqual([]);
  });

  it('adds the queued person to the project when "Also add to project" was on', async () => {
    const task = makeTask({ assigneeIds: [] });
    const setAssignees = jest.fn();
    const resolve = jest.fn().mockResolvedValue([{ ...rajesh, personId: 'raj', state: 'dormant' }]);
    assignPicked(
      task,
      ['me'],
      { selected: [rajesh], added: [rajesh], alsoAddToProject: true },
      { setAssignees, resolve, latestTask: async () => null },
    );
    await flush();
    expect(setAssignees).toHaveBeenLastCalledWith(task, ['raj'], {
      addToProject: [{ personId: 'raj', state: 'dormant' }],
    });
  });

  it('keeps a refused number as failed and retries on "Try again"', async () => {
    const task = makeTask({ assigneeIds: ['amit'] });
    const setAssignees = jest.fn();
    const resolve = jest
      .fn()
      .mockRejectedValueOnce({ code: 'functions/invalid-argument' })
      .mockResolvedValueOnce([{ ...rajesh, personId: 'raj', state: 'dormant' }]);
    assignPicked(
      task,
      ['me', 'amit'],
      { selected: [amit, rajesh], added: [rajesh], alsoAddToProject: false },
      { setAssignees, resolve, latestTask: async () => task },
    );
    await flush();
    const key = assignOpKey(task.id, rajesh.key);
    expect(useMemberOps.getState().ops[key]?.status).toBe('failed');
    retryMemberOp(key);
    await flush();
    expect(setAssignees).toHaveBeenLastCalledWith(task, ['amit', 'raj'], { addToProject: [] });
    expect(useMemberOps.getState().ops[key]).toBeUndefined();
  });

  it('does nothing more when the task was deleted meanwhile', async () => {
    const task = makeTask({ assigneeIds: [] });
    const setAssignees = jest.fn();
    assignPicked(
      task,
      ['me'],
      { selected: [rajesh], added: [rajesh], alsoAddToProject: false },
      {
        setAssignees,
        resolve: async () => [{ ...rajesh, personId: 'raj', state: 'dormant' }],
        latestTask: async () => makeTask({ deletedAt: { toMillis: () => 1 } as never }),
      },
    );
    await flush();
    // Only the immediate write (no known people: unchanged list, task-actions skips it).
    expect(setAssignees).toHaveBeenCalledTimes(1);
  });
});
