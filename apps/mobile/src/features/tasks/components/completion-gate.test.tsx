/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, renderHook } from '@testing-library/react-native';

import { toast } from '@/components/ui/toast';
import { useAuthStore } from '@/stores/auth';

import { useTaskCompletion } from './completion-gate';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';
import * as actions from '../data/task-actions';

jest.mock('@/components/ui/alert-dialog', () => require('../__fixtures__/stubs').alertDialogStub);
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('../data/task-actions', () => ({
  applyCircleIntent: jest.fn(),
  changeStatus: jest.fn(),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ personId: id, name: 'Rajesh' }) }),
}));

const project = makeProject({ ownerId: 'raj', memberIds: ['me', 'raj'], approver: 'raj' });
const task = makeTask({ assigneeIds: ['me'] });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' } as never);
});
afterEach(() => jest.useRealTimers());

const settle = () => act(async () => jest.advanceTimersByTime(1000));

it('a card dropped on Done goes back, and the approver is asked (KD-94)', async () => {
  const { result } = await renderHook(() => useTaskCompletion());
  const write = jest.fn();
  const onCancel = jest.fn();
  const onDone = jest.fn();
  await act(async () => result.current.moveTo(project, task, 'done', { write, onCancel, onDone }));
  await settle();
  expect(write).not.toHaveBeenCalled();
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(actions.applyCircleIntent).toHaveBeenCalledWith(
    project,
    task,
    { kind: 'ask', completes: true, approverId: 'raj' },
    undefined,
    undefined,
  );
  // Written, but the task is where it was: nothing to announce.
  expect(onDone).toHaveBeenCalledWith(false);
  expect(toast).toHaveBeenCalledWith('Rajesh has been asked to approve.');
});

it('says who it waits for, and writes nothing', async () => {
  const { result } = await renderHook(() => useTaskCompletion());
  const done = makeTask({ completion: { mode: 'any', doneBy: { me: ts(1) } } } as never);
  await act(async () => result.current.moveTo(project, done, 'done'));
  await settle();
  expect(actions.applyCircleIntent).not.toHaveBeenCalled();
  expect(actions.changeStatus).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledWith('Waiting for Rajesh to approve.');
});

it('the approver just moves it', async () => {
  useAuthStore.setState({ pid: 'raj' } as never);
  const { result } = await renderHook(() => useTaskCompletion());
  const write = jest.fn();
  await act(async () => result.current.moveTo(project, task, 'done', { write }));
  await settle();
  expect(write).toHaveBeenCalledTimes(1);
  expect(toast).not.toHaveBeenCalled();
});
