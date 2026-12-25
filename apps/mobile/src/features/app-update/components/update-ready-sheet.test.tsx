import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { AppState, TextInput } from 'react-native';

import { FormScreen } from '@/components/form-screen';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { resetSheetQueue } from '@/components/ui/sheet-queue';
import { TestIds } from '@/constants/test-ids';
import { useAttachmentOutbox, type OutboxEntry } from '@/data/attachment-outbox';
import { useLocaleStore } from '@/i18n';

import { START_DELAY_MS, UpdateReadyHost } from './update-ready-sheet';
import * as updates from '../data/updates';
import { CHECK_EVERY_MS, LATER_MS } from '../domain/update-prompt';
import { useUpdatePrompt } from '../stores/update-prompt';

let mockParams: { preview?: string } = {};
jest.mock('expo-router', () => ({ useGlobalSearchParams: () => mockParams }));
jest.mock('../data/updates', () => ({
  updatesSupported: jest.fn(() => true),
  downloadCriticalUpdate: jest.fn(async () => true),
  restartOnUpdate: jest.fn(async () => undefined),
}));
const u = updates as jest.Mocked<typeof updates>;
const id = TestIds.updateReady;

let emit: (state: 'active' | 'background') => void;
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
/** Leaves the app for `ms` and comes back. */
const leaveFor = async (ms: number) => {
  await act(async () => emit('background'));
  await act(async () => jest.setSystemTime(Date.now() + ms));
  await act(async () => emit('active'));
  await wait(3000);
};
const shown = () => screen.queryByTestId(id.sheet) !== null;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  resetSheetQueue();
  mockParams = {};
  u.updatesSupported.mockReturnValue(true);
  u.downloadCriticalUpdate.mockResolvedValue(true);
  u.restartOnUpdate.mockResolvedValue(undefined);
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    emit = (state) => {
      AppState.currentState = state;
      listener(state);
    };
    return { remove: jest.fn() } as never;
  });
  useUpdatePrompt.setState({ phase: 'none', laterAt: null, lastCheckAt: null });
  useAttachmentOutbox.setState({ entries: {} });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  useLocaleStore.setState({ locale: 'en' });
});

describe('Update ready (KD-67)', () => {
  it('shows after the download; only a tap restarts', async () => {
    await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS);
    await wait(3000);
    expect(screen.getByText('Update ready')).toBeTruthy();
    expect(
      screen.getByText('This update fixes an important problem. Restarting takes a few seconds.'),
    ).toBeTruthy();
    expect(u.restartOnUpdate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(id.restart));
    expect(u.restartOnUpdate).toHaveBeenCalledTimes(1);
  });

  it('the first check starts after the first screen, not with it', async () => {
    await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS - 1);
    expect(u.downloadCriticalUpdate).not.toHaveBeenCalled();
    await wait(1);
    expect(u.downloadCriticalUpdate).toHaveBeenCalledTimes(1);
  });

  it('a normal update, a failed check and an unsupported build show nothing', async () => {
    u.downloadCriticalUpdate.mockResolvedValueOnce(false);
    const first = await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS);
    await wait(3000);
    expect(shown()).toBe(false);
    // Next time, but not within 15 minutes.
    u.downloadCriticalUpdate.mockRejectedValueOnce(new Error('offline'));
    await leaveFor(CHECK_EVERY_MS / 2);
    expect(u.downloadCriticalUpdate).toHaveBeenCalledTimes(1);
    await leaveFor(CHECK_EVERY_MS);
    expect(u.downloadCriticalUpdate).toHaveBeenCalledTimes(2);
    expect(shown()).toBe(false);
    await leaveFor(CHECK_EVERY_MS);
    expect(shown()).toBe(true);
    await first.unmount();

    u.updatesSupported.mockReturnValue(false);
    u.downloadCriticalUpdate.mockClear();
    await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS);
    await wait(3000);
    expect(shown()).toBe(false);
    expect(u.downloadCriticalUpdate).not.toHaveBeenCalled();
  });

  it('Later: back on a return an hour later, not before and not without leaving', async () => {
    await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS);
    await wait(3000);
    await fireEvent.press(screen.getByTestId(id.later));
    await wait(1000);
    expect(shown()).toBe(false);
    await leaveFor(LATER_MS / 2);
    expect(shown()).toBe(false);
    await wait(LATER_MS);
    expect(shown()).toBe(false);
    await leaveFor(1000);
    expect(shown()).toBe(true);
    // Downloaded once: no more checks while it waits to be applied.
    expect(u.downloadCriticalUpdate).toHaveBeenCalledTimes(1);
  });

  it('waits for a form, a sheet, a focused text box and an upload', async () => {
    const sheet = React.createRef<SheetRef>();
    const tree = (form: boolean) => (
      <>
        {form ? <FormScreen>{null}</FormScreen> : null}
        <Sheet ref={sheet}>{null}</Sheet>
        <UpdateReadyHost />
      </>
    );
    const view = await render(tree(true));
    await wait(5000);
    expect(shown()).toBe(false);

    await act(async () => sheet.current?.present());
    await view.rerender(tree(false));
    await wait(5000);
    expect(shown()).toBe(false);

    const focus = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
    await act(async () => sheet.current?.dismiss());
    await wait(5000);
    expect(shown()).toBe(false);

    const entry = { id: 'a', state: 'uploading' } as OutboxEntry;
    useAttachmentOutbox.setState({ entries: { a: entry } });
    focus.mockReturnValue(null as never);
    await wait(5000);
    expect(shown()).toBe(false);

    useAttachmentOutbox.setState({ entries: { a: { ...entry, state: 'waiting' } } });
    await wait(3000);
    expect(shown()).toBe(true);
  });

  it('a restart that fails closes the sheet as Later does', async () => {
    u.restartOnUpdate.mockRejectedValueOnce(new Error('no'));
    await render(<UpdateReadyHost />);
    await wait(START_DELAY_MS);
    await wait(3000);
    await fireEvent.press(screen.getByTestId(id.restart));
    await wait(1000);
    expect(shown()).toBe(false);
    expect(useUpdatePrompt.getState().phase).toBe('later');
  });

  it('the dev preview (tour) needs no update and restarts nothing', async () => {
    mockParams = { preview: 'update-ready' };
    u.updatesSupported.mockReturnValue(false);
    await render(<UpdateReadyHost />);
    expect(shown()).toBe(true);
    await fireEvent.press(screen.getByTestId(id.restart));
    await wait(1000);
    expect(shown()).toBe(false);
    expect(u.restartOnUpdate).not.toHaveBeenCalled();
  });

  it.each([
    ['hi', 'अपडेट तैयार है'],
    ['fr', 'Mise à jour prête'],
    ['de', 'Update bereit'],
  ] as const)('is translated (%s)', async (locale, title) => {
    useLocaleStore.setState({ locale });
    mockParams = { preview: 'update-ready' };
    await render(<UpdateReadyHost />);
    expect(screen.getByText(title)).toBeTruthy();
  });
});
