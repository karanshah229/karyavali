import { canChangeVideos, prepareVideo, videoInfo } from './video-native';

const mockRemove = jest.fn();
let mockListener: (event: { id: string; progress: number }) => void = () => undefined;
const mockModule = {
  getInfo: jest.fn(),
  prepare: jest.fn(),
  cancel: jest.fn(async () => undefined),
  addListener: (_name: string, listener: typeof mockListener) => {
    mockListener = listener;
    return { remove: mockRemove };
  },
};
let mockPresent = true;
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => (mockPresent ? mockModule : null),
}));

const made = { uri: 'out', durationMs: 5000, width: 720, height: 1280, size: 9, hasAudio: false };

beforeEach(() => {
  jest.clearAllMocks();
  mockPresent = true;
});

describe('own video module (KD-87)', () => {
  it('passes the change on and reports only its own progress', async () => {
    mockModule.prepare.mockImplementation(async ({ id }: { id: string }) => {
      mockListener({ id: 'another', progress: 0.9 });
      mockListener({ id, progress: 0.4 });
      return made;
    });
    const seen: number[] = [];
    const { video } = prepareVideo('in', { startMs: 1000, endMs: 6000, mute: true }, (part) =>
      seen.push(part),
    );
    await expect(video).resolves.toEqual(made);
    expect(mockModule.prepare).toHaveBeenCalledWith(
      expect.objectContaining({ uri: 'in', startMs: 1000, endMs: 6000, mute: true }),
    );
    expect(seen).toEqual([0.4]);
    expect(mockRemove).toHaveBeenCalled();
  });

  it('cancels the right one and says so', async () => {
    let reject: (error: object) => void = () => undefined;
    mockModule.prepare.mockReturnValue(new Promise((_resolve, no) => (reject = no)));
    const { video, cancel } = prepareVideo('in');
    cancel();
    const [{ id }] = mockModule.prepare.mock.calls[0] as [{ id: string }];
    expect(mockModule.cancel).toHaveBeenCalledWith(id);
    reject({ code: 'ERR_VIDEO_CANCELLED' });
    await expect(video).rejects.toMatchObject({ problem: 'cancelled' });
  });

  it('names what went wrong', async () => {
    mockModule.getInfo.mockRejectedValueOnce({ code: 'ERR_VIDEO_UNREADABLE' });
    await expect(videoInfo('in')).rejects.toMatchObject({ problem: 'unreadable' });
    mockModule.getInfo.mockRejectedValueOnce(new Error('something else'));
    await expect(videoInfo('in')).rejects.toMatchObject({ problem: 'failed' });
  });

  it('is not there in older apps', async () => {
    mockPresent = false;
    expect(canChangeVideos()).toBe(false);
    await expect(prepareVideo('in').video).rejects.toMatchObject({ problem: 'unsupported' });
  });
});
