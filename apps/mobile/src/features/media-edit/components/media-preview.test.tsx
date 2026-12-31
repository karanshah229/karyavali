/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { MediaPreview } from './media-preview';
import { previewThumb } from '../data/compress-photo';

jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('../data/compress-photo', () => ({
  previewThumb: jest.fn(async (uri: string) => ({ uri: `t-${uri}`, width: 200, height: 150 })),
  previewEdit: jest.fn(async (p: { uri: string }) => ({ uri: `e-${p.uri}`, width: 9, height: 9 })),
}));
jest.mock('../data/engine', () => ({ discard: jest.fn() }));
jest.mock('react-native-gesture-handler', () => {
  const { View } = require('react-native');
  const chain: object = new Proxy({}, { get: () => () => chain });
  return {
    Gesture: { Pan: () => chain },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: View,
  };
});

const M = TestIds.mediaPreview;
const C = TestIds.cropEditor;
const photo = (name: string, mime = 'image/jpeg') => ({ uri: name, name, mime, size: 1 });
const press = (id: string) =>
  act(async () => {
    await fireEvent.press(screen.getByTestId(id));
  });

async function open(
  names: string[],
  props: Partial<React.ComponentProps<typeof MediaPreview>> = {},
) {
  const calls = { onAdd: jest.fn(), onClose: jest.fn(), onMore: jest.fn(async () => []) };
  await render(<MediaPreview photos={names.map((n) => photo(n))} max={10} {...calls} {...props} />);
  await act(async () => undefined);
  return calls;
}

it('adds an untouched photo with one press', async () => {
  const { onAdd } = await open(['a.jpg']);
  expect(screen.getByTestId(M.counter)).toHaveTextContent('Photo');
  await press(M.add);
  expect(onAdd).toHaveBeenCalledWith([photo('a.jpg')]);
});

it('crops with buttons, undoes, redoes, and hands the edit over', async () => {
  const { onAdd } = await open(['a.jpg', 'b.jpg']);
  await press(M.item(1));
  expect(screen.getByTestId(M.counter)).toHaveTextContent('2 of 2');
  await press(M.crop);
  await press(C.more('left'));
  await press(C.more('left'));
  expect(screen.getByTestId(C.side('left'))).toHaveTextContent('Left 10%');
  await press(C.rotate);
  await press(C.done);
  expect(screen.getByTestId(M.photo).props.accessibilityLabel).toBe('Photo 2 of 2, edited');
  await press(M.undo);
  expect(screen.getByTestId(M.photo).props.accessibilityLabel).toBe('Photo 2 of 2');
  await press(M.redo);
  await press(M.add);
  const [[added]] = onAdd.mock.calls;
  expect(added[0]).toEqual(photo('a.jpg'));
  expect(added[1].edit.turns).toBe(1);
  expect(added[1].edit.crop.x).toBeCloseTo(0.1);
  expect(added[1].edit.crop.w).toBeCloseTo(0.9);
});

it('leaves the photo alone when the crop editor is closed', async () => {
  const { onClose } = await open(['a.jpg']);
  await press(M.crop);
  await press(C.rotate);
  await press(C.close);
  await press(M.close);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('asks before it throws edits away, and only then', async () => {
  const { onClose } = await open(['a.jpg']);
  await press(M.crop);
  await press(C.shape('square'));
  await press(C.done);
  await press(M.close);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByText('Discard changes?')).toBeTruthy();
  await press(M.discard);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('removes a photo, and closes after the last', async () => {
  const { onAdd, onClose } = await open(['a.jpg', 'b.jpg']);
  await press(M.remove);
  await press(M.add);
  expect(onAdd).toHaveBeenCalledWith([photo('b.jpg')]);
  await press(M.remove);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('asks before it removes an edited photo', async () => {
  await open(['a.jpg', 'b.jpg']);
  await press(M.crop);
  await press(C.rotate);
  await press(C.done);
  await press(M.remove);
  expect(screen.getByText('Remove this photo?')).toBeTruthy();
  await press(M.removeConfirm);
  expect(screen.getByTestId(M.counter)).toHaveTextContent('Photo');
});

it('adds more photos up to the limit', async () => {
  const onMore = jest.fn(async () => [photo('c.jpg'), photo('d.jpg')]);
  await open(['a.jpg', 'b.jpg'], { max: 4, onMore: onMore as never });
  await press(M.more);
  expect(onMore).toHaveBeenCalledWith(2);
  expect(screen.getByTestId(M.add)).toHaveTextContent('Add 4');
  expect(screen.queryByTestId(M.more)).toBeNull();
});

it('has no strip where one photo is wanted', async () => {
  await open(['a.jpg'], { max: 1 });
  expect(screen.queryByTestId(M.item(0))).toBeNull();
  expect(screen.queryByTestId(M.more)).toBeNull();
});

it('shows a GIF but does not edit it', async () => {
  await open([], { photos: [photo('a.gif', 'image/gif')] });
  expect(screen.getByText("GIFs can't be edited.")).toBeTruthy();
  expect(screen.getByTestId(M.crop).props.accessibilityState.disabled).toBe(true);
});

it('says when a photo can not be shown', async () => {
  jest.mocked(previewThumb).mockRejectedValueOnce(new Error('HEIC'));
  await open(['a.heic']);
  expect(screen.getByText("This photo can't be shown.")).toBeTruthy();
  expect(screen.getByTestId(M.crop).props.accessibilityState.disabled).toBe(true);
});

it('reads one photo at a time', async () => {
  let running = 0;
  let most = 0;
  jest.mocked(previewThumb).mockImplementation(async (uri) => {
    running += 1;
    most = Math.max(most, running);
    await Promise.resolve();
    running -= 1;
    return { uri, width: 4, height: 3, bytes: 1 };
  });
  await open(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  expect(most).toBe(1);
  expect(jest.mocked(previewThumb).mock.calls.length).toBeGreaterThanOrEqual(10);
});
