import type { Recording } from '../domain/recording';

export type RecorderEvents = {
  /** A call, or the app was left: paused, and what was recorded is kept. */
  onInterrupted(): void;
  /** The microphone is gone: only `stop` is left. */
  onLost(): void;
};

export type LiveRecorder = {
  pause(): void;
  resume(): Promise<void>;
  stop(): Promise<Recording>;
  /** Ends it and throws the recording away. */
  cancel(): void;
  /** How long it is, and how loud it is now (0 to 1). */
  read(): { ms: number; level: number };
};

export class NoMicrophone extends Error {}
