/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TestIds } from '@/constants/test-ids';
import { discardCopy } from '@/features/media-edit';
import { isInProgress } from '@/lib/in-progress';

import { VoiceRecorder } from './voice-recorder';
import * as device from '../data/recorder';

import type { RecorderEvents } from '../data/recorder';

const IDS = TestIds.voice;
const recording = { uri: 'file:///cache/v.m4a', mime: 'audio/mp4', durationMs: 23_000 };

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('../../tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/features/media-edit', () => ({ discardCopy: jest.fn() }));
jest.mock('@/lib/system-settings', () => ({ openSystemSettings: jest.fn() }));
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock('../data/recorder', () => ({
  NoMicrophone: class extends Error {},
  prepareRecorder: jest.fn(),
  micPermission: jest.fn(),
  askForMic: jest.fn(),
  startRecorder: jest.fn(),
}));

let now = { ms: 0, level: 0 };
let events: RecorderEvents;
const live = {
  pause: jest.fn(),
  resume: jest.fn(async () => undefined),
  stop: jest.fn(async () => recording),
  cancel: jest.fn(),
  read: () => now,
};
const onDone = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  now = { ms: 0, level: 0 };
  jest.mocked(device.micPermission).mockResolvedValue('granted');
  jest.mocked(device.startRecorder).mockImplementation(async (e) => {
    events = e;
    return live;
  });
});
afterEach(() => jest.useRealTimers());

const tap = (id: string) => act(async () => void fireEvent.press(screen.getByTestId(id)));
/** As a person does: after seeing what the last tap did. */
const press = async (id: string) => {
  await act(async () => void jest.advanceTimersByTime(600));
  await tap(id);
};
async function open() {
  await render(<VoiceRecorder onDone={onDone} />);
  await act(async () => undefined);
}
async function record(ms: number) {
  now = { ms, level: 0.5 };
  await act(async () => void jest.advanceTimersByTime(100));
}

describe('VoiceRecorder (KD-87)', () => {
  it('says what the microphone is for before the system asks', async () => {
    jest.mocked(device.micPermission).mockResolvedValue('ask');
    jest.mocked(device.askForMic).mockResolvedValue('granted');
    await open();
    expect(
      screen.getByText('Karyavali uses the microphone only while you record a voice note.'),
    ).toBeTruthy();
    expect(device.askForMic).not.toHaveBeenCalled();
    await press(IDS.allow);
    expect(screen.getByTestId(IDS.title)).toHaveTextContent('Recording');
  });

  it('shows the way to the settings when it was refused', async () => {
    jest.mocked(device.micPermission).mockResolvedValue('refused');
    await open();
    expect(screen.getByTestId(IDS.title)).toHaveTextContent('Microphone is off');
    expect(screen.getByTestId(IDS.settings)).toBeTruthy();
    expect(device.startRecorder).not.toHaveBeenCalled();
  });

  it('records, pauses, is heard first and then added', async () => {
    await open();
    await record(18_200);
    expect(screen.getByTestId(IDS.clock)).toHaveTextContent('0:18');
    await press(IDS.pause);
    expect(screen.getByTestId(IDS.title)).toHaveTextContent('Paused');
    await press(IDS.resume);
    await press(IDS.stop);
    expect(screen.getByText('Only you can hear it until you add it.')).toBeTruthy();
    expect(screen.getByText('0:00 of 0:23', { includeHiddenElements: true })).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    await press(IDS.add);
    expect(onDone).toHaveBeenCalledWith(recording);
    expect(discardCopy).not.toHaveBeenCalled();
  });

  it('a double tap on Stop does not add it', async () => {
    await open();
    await record(4000);
    await press(IDS.stop);
    await tap(IDS.add);
    expect(onDone).not.toHaveBeenCalled();
    await press(IDS.add);
    expect(onDone).toHaveBeenCalledWith(recording);
  });

  it('counts as in progress while it records, saves and is heard', async () => {
    let saved: (made: typeof recording) => void = () => undefined;
    live.stop.mockImplementationOnce(() => new Promise((resolve) => (saved = resolve)));
    await open();
    await record(4000);
    expect(isInProgress()).toBe(true);
    await press(IDS.stop);
    expect(screen.getByText('Preparing…')).toBeTruthy();
    expect(isInProgress()).toBe(true);
    await act(async () => saved(recording));
    expect(isInProgress()).toBe(true);
    await press(IDS.add);
    expect(isInProgress()).toBe(false);
  });

  it('keeps what was recorded when a call comes', async () => {
    await open();
    await record(4000);
    await act(async () => events.onInterrupted());
    expect(screen.getByText(/Nothing is lost/)).toBeTruthy();
    await press(IDS.stop);
    expect(screen.getByTestId(IDS.add)).toBeTruthy();
  });

  it('ends by itself after 5 minutes', async () => {
    await open();
    await record(280_000);
    expect(screen.getByText('20 seconds left')).toBeTruthy();
    await record(300_050);
    expect(live.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/It reached 5 minutes/)).toBeTruthy();
  });

  it('asks before a recording is thrown away', async () => {
    await open();
    await record(4000);
    await press(IDS.close);
    expect(live.pause).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    await press(IDS.discard);
    expect(onDone).toHaveBeenCalledWith(null);
  });

  it('deletes the file when it is not added', async () => {
    await open();
    await record(4000);
    await press(IDS.stop);
    await press(IDS.delete);
    await press(IDS.discard);
    expect(onDone).toHaveBeenCalledWith(null);
    expect(discardCopy).toHaveBeenCalledWith(recording.uri);
  });

  it('does not keep a slip of the finger', async () => {
    await open();
    await record(200);
    await press(IDS.stop);
    expect(screen.getByText('That was too short to keep.')).toBeTruthy();
    expect(live.cancel).toHaveBeenCalled();
  });

  it('closes at once when nothing was recorded, and stops a recorder that is left', async () => {
    jest.mocked(device.startRecorder).mockRejectedValue(new device.NoMicrophone());
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await open();
    expect(screen.getByText('No microphone was found.')).toBeTruthy();
    await press(IDS.close);
    expect(onDone).toHaveBeenCalledWith(null);
  });
});
