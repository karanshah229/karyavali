import { AppState } from 'react-native';

import { audio } from './native-audio';

import type { Sound, SoundEvents } from './sound-types';

/** One voice note that is loaded, on the phone (KD-87). Same function as sound.web.ts. */
export function openSound(uri: string, events: SoundEvents): Sound {
  const { createAudioPlayer, setAudioModeAsync } = audio();
  // Music of other apps stops for it and may go on afterwards. Nothing plays in the background.
  void setAudioModeAsync({
    interruptionMode: 'doNotMix',
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
  }).catch(() => undefined);
  const player = createAudioPlayer({ uri }, { updateInterval: 200 });
  const status = player.addListener('playbackStatusUpdate', (now) => {
    if (now.error) events.onFailed();
    else if (now.didJustFinish) events.onEnded();
    else events.onProgress(now.currentTime * 1000, now.playing);
  });
  const app = AppState.addEventListener('change', (next) => {
    // expo-audio pauses it too, but would play on by itself when the app is back.
    if (next === 'background') player.pause();
  });
  return {
    play: () => player.play(),
    pause: () => player.pause(),
    seek: (ms) => void player.seekTo(ms / 1000).catch(() => undefined),
    close: () => {
      status.remove();
      app.remove();
      player.pause();
      player.remove();
    },
  };
}
