export type SoundEvents = {
  onProgress(ms: number, playing: boolean): void;
  onEnded(): void;
  onFailed(): void;
};

export type Sound = {
  play(): void;
  pause(): void;
  seek(ms: number): void;
  close(): void;
};
