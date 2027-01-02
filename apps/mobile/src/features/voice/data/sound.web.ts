import type { Sound, SoundEvents } from './sound-types';

/** One voice note that is loaded, in a browser (KD-87). */
export function openSound(uri: string, events: SoundEvents): Sound {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = uri;
  const progress = () => events.onProgress(audio.currentTime * 1000, !audio.paused);
  const listeners: [string, () => void][] = [
    ['timeupdate', progress],
    ['play', progress],
    ['pause', () => audio.ended || progress()],
    ['ended', events.onEnded],
    ['error', events.onFailed],
  ];
  listeners.forEach(([name, run]) => audio.addEventListener(name, run));
  return {
    play: () => {
      audio.play().catch((error: unknown) => {
        // AbortError: paused or closed before it began.
        if ((error as { name?: string }).name !== 'AbortError') events.onFailed();
      });
    },
    pause: () => audio.pause(),
    seek: (ms) => {
      audio.currentTime = ms / 1000;
    },
    close: () => {
      listeners.forEach(([name, run]) => audio.removeEventListener(name, run));
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}
