import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Keyboard } from 'react-native';

import { runAfterSheetsClose } from '@/components/ui/sheet';
import { TestIds } from '@/constants/test-ids';

import { PhotoPicker } from './photo-picker';
import { pickPhoto } from '../data/avatar';

const mockQueue: (() => void)[] = [];
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: jest.fn((fn: () => void) => mockQueue.push(fn)),
}));
jest.mock('../data/avatar', () => ({ pickPhoto: jest.fn() }));

const ids = TestIds.photoMenu;
const onChange = jest.fn();

const show = (uri: string | null = null) =>
  render(
    <PhotoPicker name="Asha" uri={uri} onChange={onChange} avatarTestID="a" buttonTestID="b" />,
  );
/** What the sheet runs once its close animation has ended. */
const sheetClosed = () =>
  act(async () => {
    for (const fn of mockQueue.splice(0)) fn();
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockQueue.length = 0;
  jest.mocked(pickPhoto).mockResolvedValue('file:///new.jpg');
});

describe('PhotoPicker menu (KD-88)', () => {
  it('opens the menu sheet from the button and the photo, with the keyboard out of the way', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await show();
    expect(screen.queryByTestId(ids.sheet)).toBeNull();
    await fireEvent.press(screen.getByTestId('b'));
    expect(screen.getByTestId(ids.sheet)).toBeTruthy();
    expect(dismiss).toHaveBeenCalled();
    expect(screen.getByRole('menuitem', { name: 'Take photo' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Choose photo' })).toBeTruthy();
    expect(screen.queryByTestId(ids.removePhoto)).toBeNull();
    expect(screen.queryByText('Cancel')).toBeNull();
    await screen.unmount();

    await show();
    await fireEvent.press(screen.getByTestId('a'));
    expect(screen.getByTestId(ids.sheet)).toBeTruthy();
  });

  it.each([
    [ids.takePhoto, 'camera'],
    [ids.choosePhoto, 'library'],
  ])('%s opens the %s only after the sheet has closed', async (row, source) => {
    await show();
    await fireEvent.press(screen.getByTestId('b'));
    await fireEvent.press(screen.getByTestId(row));
    expect(screen.queryByTestId(ids.sheet)).toBeNull();
    expect(runAfterSheetsClose).toHaveBeenCalledTimes(1);
    expect(pickPhoto).not.toHaveBeenCalled();
    await sheetClosed();
    expect(pickPhoto).toHaveBeenCalledWith(source);
    expect(onChange).toHaveBeenCalledWith('file:///new.jpg');
  });

  it('keeps the photo when the picker is closed or fails', async () => {
    await show('file:///old.jpg');
    for (const result of [() => Promise.resolve(null), () => Promise.reject(new Error('no'))]) {
      jest.mocked(pickPhoto).mockImplementationOnce(result);
      await fireEvent.press(screen.getByTestId('b'));
      await fireEvent.press(screen.getByTestId(ids.choosePhoto));
      await sheetClosed();
    }
    expect(pickPhoto).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('offers Remove photo last when there is one, also after the sheet has closed', async () => {
    await show('file:///old.jpg');
    await fireEvent.press(screen.getByTestId('b'));
    const rows = screen.getAllByRole('menuitem');
    expect(rows.map((r) => r.props.testID)).toEqual([
      ids.takePhoto,
      ids.choosePhoto,
      ids.removePhoto,
    ]);
    await fireEvent.press(screen.getByTestId(ids.removePhoto));
    expect(onChange).not.toHaveBeenCalled();
    await sheetClosed();
    expect(onChange).toHaveBeenCalledWith(null);
    expect(pickPhoto).not.toHaveBeenCalled();
  });
});
