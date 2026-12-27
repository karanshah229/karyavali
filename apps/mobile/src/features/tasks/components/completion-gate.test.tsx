/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Pressable } from 'react-native';

import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { useTaskCompletion } from './completion-gate';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';
import * as actions from '../data/task-actions';

jest.mock('@/components/ui/alert-dialog', () => require('../__fixtures__/stubs').alertDialogStub);
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('../data/task-actions', () => ({
  applyCircleIntent: jest.fn(),
  changeStatus: jest.fn(),
  finishWithPhoto: jest.fn(),
}));
const mockPick = jest.fn();
jest.mock('../data/attachment-files', () => ({
  pickAttachments: (...args: unknown[]) => mockPick(...args),
}));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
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

describe('a task that needs a photo (KD-91)', () => {
  const photoProject = makeProject({ ownerId: 'raj', memberIds: ['me', 'raj'] });
  const photoTask = makeTask({ assigneeIds: ['me'], creatorId: 'raj', needsPhoto: true } as never);
  const file = { name: 'p.jpg' };
  const onDone = jest.fn();

  function Circle() {
    const { toggle, element } = useTaskCompletion();
    return (
      <>
        <Pressable
          role="button"
          testID="circle"
          onPress={() => toggle(photoProject, photoTask, { onDone })}
        />
        {element}
      </>
    );
  }
  const open = async () => {
    await render(<Circle />);
    await fireEvent.press(screen.getByTestId('circle'));
    await settle();
  };

  it('opens the sheet, and finishes with the photo that was taken', async () => {
    mockPick.mockResolvedValue({ files: [file], rejected: [] });
    await open();
    expect(screen.queryByTestId(TestIds.photo.without)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.photo.take));
    await settle();
    expect(mockPick).toHaveBeenCalledWith('camera', 1);
    expect(actions.finishWithPhoto).toHaveBeenCalledWith(photoTask, file);
    expect(actions.applyCircleIntent).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(false);
  });

  it('writes nothing when no photo was chosen', async () => {
    mockPick.mockResolvedValue({ files: [], rejected: [] });
    await open();
    await fireEvent.press(screen.getByTestId(TestIds.photo.choose));
    await settle();
    expect(actions.finishWithPhoto).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('asks who gave the work whether to complete it anyway', async () => {
    useAuthStore.setState({ pid: 'raj' } as never);
    await open();
    expect(screen.getByText('No photo yet')).toBeTruthy();
    expect(actions.applyCircleIntent).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Complete'));
    await settle();
    expect(actions.applyCircleIntent).toHaveBeenCalledTimes(1);
  });
});
