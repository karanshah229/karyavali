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
const mockChoose = jest.fn();
const mockPrepare = jest.fn();
jest.mock('../data/attachment-files', () => ({
  chooseFiles: (...args: unknown[]) => mockChoose(...args),
  prepareFiles: (...args: unknown[]) => mockPrepare(...args),
}));
// The preview has its own tests: here it only has "Add" and "Close".
jest.mock('@/features/media-edit', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    discardCopy: jest.fn(),
    MediaPreview: (p: { photos: object[]; onAdd(photos: object[]): void; onClose(): void }) => (
      <>
        <Text testID="preview-add" onPress={() => p.onAdd(p.photos)} />
        <Text testID="preview-close" onPress={p.onClose} />
      </>
    ),
  };
});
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

  /** "Add" in the preview (KD-87). */
  const addIt = async () => {
    await settle();
    await fireEvent.press(screen.getByTestId('preview-add'));
    await settle();
  };

  /** The camera returns at once; `finish` ends the preparing. */
  const slowPhoto = () => {
    let finish: (outcome: unknown) => void = () => undefined;
    let fail: (error: Error) => void = () => undefined;
    mockChoose.mockResolvedValue({ picked: [file] });
    mockPrepare.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    );
    return {
      finish: (outcome: unknown) => act(async () => finish(outcome)),
      fail: () => act(async () => fail(new Error('out of memory'))),
    };
  };
  const id = `photo-${photoTask.projectId}-${photoTask.id}`;

  it('opens the sheet, says that it prepares the photo, and finishes with it', async () => {
    const photo = slowPhoto();
    await open();
    expect(screen.queryByTestId(TestIds.photo.without)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.photo.take));
    await settle();
    expect(mockChoose).toHaveBeenCalledWith('camera', 1);
    // Still in the preview: nothing to say or write yet.
    expect(toast).not.toHaveBeenCalled();
    expect(mockPrepare).not.toHaveBeenCalled();
    await addIt();
    expect(toast).toHaveBeenLastCalledWith('Preparing your photo…', { id, duration: Infinity });
    expect(actions.finishWithPhoto).not.toHaveBeenCalled();
    await photo.finish({ files: [file], rejected: [] });
    expect(actions.finishWithPhoto).toHaveBeenCalledWith(photoTask, file);
    // In place of the first message.
    expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/^Sending your photo/), {
      id,
      duration: 4000,
    });
    expect(actions.applyCircleIntent).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(false);
  });

  it('asks for no second photo while one is prepared: circle, Mark done and Done Status', async () => {
    const photo = slowPhoto();
    await open();
    await fireEvent.press(screen.getByTestId(TestIds.photo.take));
    await addIt();
    expect(screen.queryByTestId(TestIds.photo.sheet)).toBeNull();
    await fireEvent.press(screen.getByTestId('circle'));
    await settle();
    expect(screen.queryByTestId(TestIds.photo.sheet)).toBeNull();

    // Another screen has its own hook, and knows too.
    const other = await renderHook(() => useTaskCompletion());
    const write = jest.fn();
    const onCancel = jest.fn();
    jest.mocked(toast).mockClear();
    await act(async () => {
      other.result.current.moveTo(photoProject, photoTask, 'done', { write, onCancel });
      other.result.current.markPart(photoProject, photoTask, true);
      other.result.current.newPhoto(photoProject, photoTask);
    });
    await settle();
    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenLastCalledWith('Preparing your photo…', { id, duration: Infinity });
    expect(onCancel).toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(mockChoose).toHaveBeenCalledTimes(1);

    await photo.finish({ files: [file], rejected: [] });
    expect(actions.finishWithPhoto).toHaveBeenCalledTimes(1);
  });

  it('opens the camera once, and writes one photo, when tapped twice', async () => {
    const photo = slowPhoto();
    await open();
    const take = screen.getByTestId(TestIds.photo.take);
    await fireEvent.press(take);
    await fireEvent.press(take);
    await addIt();
    await photo.finish({ files: [file], rejected: [] });
    expect(mockChoose).toHaveBeenCalledTimes(1);
    expect(actions.finishWithPhoto).toHaveBeenCalledTimes(1);
    expect(actions.finishWithPhoto).toHaveBeenCalledWith(photoTask, file);
  });

  it.each(['throws', 'is reported', 'comes from the write'])(
    'says that the photo could not be prepared, and lets them try again: it %s',
    async (how) => {
      const photo = slowPhoto();
      await open();
      await fireEvent.press(screen.getByTestId(TestIds.photo.take));
      await addIt();
      if (how === 'throws') await photo.fail();
      else if (how === 'is reported')
        await photo.finish({ files: [], rejected: [{ name: 'p.jpg', reason: 'failed' }] });
      else {
        jest.mocked(actions.finishWithPhoto).mockImplementationOnce(() => {
          throw new Error('Not signed in');
        });
        await photo.finish({ files: [file], rejected: [] });
      }
      expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/couldn't be prepared/), {
        id,
        duration: 4000,
      });
      expect(onDone).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId('circle'));
      await settle();
      expect(screen.getByTestId(TestIds.photo.sheet)).toBeTruthy();
    },
  );

  it('writes nothing when the preview is closed', async () => {
    slowPhoto();
    await open();
    await fireEvent.press(screen.getByTestId(TestIds.photo.choose));
    await settle();
    await fireEvent.press(screen.getByTestId('preview-close'));
    await settle();
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(actions.finishWithPhoto).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('writes nothing when no photo was chosen', async () => {
    mockChoose.mockResolvedValue({ picked: [] });
    await open();
    await fireEvent.press(screen.getByTestId(TestIds.photo.choose));
    await settle();
    expect(actions.finishWithPhoto).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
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
