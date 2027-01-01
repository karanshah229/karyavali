import { AppState } from 'react-native';

import { micPermission, startRecorder } from './recorder';

const mockStatus = { durationMillis: 4200, metering: -25 };
const mockRecorder = {
  uri: 'file:///cache/Audio/recording-1.m4a',
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  pause: jest.fn(),
  stop: jest.fn(async () => undefined),
  release: jest.fn(),
  getStatus: () => mockStatus,
  addListener: jest.fn((..._args: unknown[]) => ({ remove: jest.fn() })),
};
const mockNew = jest.fn((..._args: unknown[]) => mockRecorder);
const mockPermission = jest.fn();
jest.mock('expo-audio', () => ({
  AudioModule: {
    AudioRecorder: function AudioRecorder(options: unknown) {
      return mockNew(options);
    },
  },
  getRecordingPermissionsAsync: () => mockPermission(),
}));
const mockDelete = jest.fn();
let mockSize = 9000;
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: jest.fn(() => ({ exists: true, list: () => [{ delete: mockDelete }] })),
  File: jest.fn(() => ({ size: mockSize, delete: mockDelete })),
}));

let appState: (state: string) => void = () => undefined;
const events = { onInterrupted: jest.fn(), onLost: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  mockSize = 9000;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appState = listener as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
});

describe('recording on the phone (KD-87)', () => {
  it('writes AAC, one channel, 32 kbit/s, after clearing what an earlier one left', async () => {
    await startRecorder(events);
    expect(mockNew).toHaveBeenCalledWith(
      expect.objectContaining({
        extension: '.m4a',
        numberOfChannels: 1,
        bitRate: 32000,
        outputFormat: 'mpeg4',
        audioEncoder: 'aac',
      }),
    );
    expect(mockDelete).toHaveBeenCalled();
  });

  it('pauses itself when the app is left, so that it does not go on by itself', async () => {
    const live = await startRecorder(events);
    appState('background');
    appState('active');
    expect(mockRecorder.pause).toHaveBeenCalledTimes(1);
    expect(events.onInterrupted).toHaveBeenCalledTimes(1);
    expect(mockRecorder.record).toHaveBeenCalledTimes(1);
    expect(live.read()).toEqual({ ms: 4200, level: 0 });
    await expect(live.stop()).resolves.toEqual({
      uri: mockRecorder.uri,
      mime: 'audio/mp4',
      durationMs: 4200,
    });
    expect(mockRecorder.release).toHaveBeenCalled();
  });

  it('does not report a pause that the person made', async () => {
    const live = await startRecorder(events);
    live.pause();
    appState('background');
    expect(events.onInterrupted).not.toHaveBeenCalled();
    await live.resume();
    expect(live.read().level).toBe(0.5);
  });

  it('fails when nothing was written', async () => {
    const live = await startRecorder(events);
    mockSize = 0;
    await expect(live.stop()).rejects.toThrow('nothing recorded');
    expect(mockRecorder.release).toHaveBeenCalled();
  });

  it('asks again as long as the system lets it', async () => {
    mockPermission.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    expect(await micPermission()).toBe('ask');
    mockPermission.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    expect(await micPermission()).toBe('refused');
  });
});
