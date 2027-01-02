import { requireOptionalNativeModule } from 'expo';

/**
 * JS side of the local native module `modules/karyavali-video` (Android, from version 0.8.0): trims
 * a video, takes its sound out and makes it smaller. Nothing uses it yet: the screens for it are
 * KD-87 slice 5. Null in older apps, on iOS and on web.
 */
export type VideoInfo = {
  durationMs: number;
  /** As it is shown, upright. */
  width: number;
  height: number;
  size: number;
  hasAudio: boolean;
};
export type PreparedVideo = VideoInfo & { uri: string };
export type VideoChange = { startMs?: number; endMs?: number | null; mute?: boolean };
/** `unsupported`: this phone can't read or write such a video. */
export type VideoProblem = 'cancelled' | 'unsupported' | 'unreadable' | 'empty' | 'failed';

export class VideoError extends Error {
  constructor(readonly problem: VideoProblem) {
    super(problem);
  }
}

type Progress = { id: string; progress: number };
type NativeVideo = {
  getInfo(uri: string): Promise<VideoInfo>;
  prepare(options: VideoChange & { id: string; uri: string }): Promise<PreparedVideo>;
  cancel(id: string): Promise<void>;
  addListener(name: 'progress', listener: (event: Progress) => void): { remove(): void };
};

const native = () => requireOptionalNativeModule<NativeVideo>('KaryavaliVideo');

const PROBLEMS: Record<string, VideoProblem> = {
  ERR_VIDEO_CANCELLED: 'cancelled',
  ERR_VIDEO_UNSUPPORTED: 'unsupported',
  ERR_VIDEO_UNREADABLE: 'unreadable',
  ERR_VIDEO_EMPTY: 'empty',
};
const problemOf = (error: unknown) =>
  new VideoError(PROBLEMS[String((error as { code?: string } | null)?.code)] ?? 'failed');

export function canChangeVideos(): boolean {
  return native() != null;
}

export async function videoInfo(uri: string): Promise<VideoInfo> {
  const module = native();
  if (!module) throw new VideoError('unsupported');
  try {
    return await module.getInfo(uri);
  } catch (error) {
    throw problemOf(error);
  }
}

let count = 0;

/** The changed video, in the app's cache and without a location. `cancel` rejects it. */
export function prepareVideo(
  uri: string,
  change: VideoChange = {},
  onProgress?: (part: number) => void,
): { video: Promise<PreparedVideo>; cancel(): void } {
  const module = native();
  if (!module)
    return {
      video: Promise.reject(new VideoError('unsupported')),
      cancel: () => undefined,
    };
  count += 1;
  const id = `${Date.now()}-${count}`;
  const progress = module.addListener('progress', (event) => {
    if (event.id === id) onProgress?.(event.progress);
  });
  const video = module
    .prepare({ ...change, id, uri })
    .catch((error: unknown) => {
      throw problemOf(error);
    })
    .finally(() => progress.remove());
  return { video, cancel: () => void module.cancel(id).catch(() => undefined) };
}
