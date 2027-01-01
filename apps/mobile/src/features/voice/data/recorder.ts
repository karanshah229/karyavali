import { Directory, File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';

import { audio, hasNativeAudio } from './native-audio';
import { NoMicrophone, type LiveRecorder, type RecorderEvents } from './recorder-types';
import { levelOf } from '../domain/levels';

import type { MicPermission } from '../domain/recording';

export { NoMicrophone, type LiveRecorder, type RecorderEvents };

/**
 * Recording on the phone (KD-87) with expo-audio: AAC, one channel, 32 kbit/s, in an .m4a file in
 * the app's cache. Same functions as recorder.web.ts.
 */
const OPTIONS = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  outputFormat: 'mpeg4',
  audioEncoder: 'aac',
} as const;

export const voiceSupported = hasNativeAudio;

/** Nothing to fetch on phones (web: recorder.web.ts). */
export function prepareRecorder(): void {}

const permissionOf = (p: { granted: boolean; canAskAgain: boolean }): MicPermission =>
  p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'refused';

export async function micPermission(): Promise<MicPermission> {
  return permissionOf(await audio().getRecordingPermissionsAsync());
}

export async function askForMic(): Promise<MicPermission> {
  const { granted } = await audio().requestRecordingPermissionsAsync();
  return granted ? 'granted' : 'refused';
}

/** Recordings of an app that was closed in the middle: unfinished, nothing can play them. */
function removeLeftovers(): void {
  try {
    const folder = new Directory(Paths.cache, 'Audio');
    if (folder.exists) folder.list().forEach((file) => file.delete());
  } catch {
    // The system clears the cache in the end.
  }
}

export async function startRecorder(events: RecorderEvents): Promise<LiveRecorder> {
  const { AudioModule, setAudioModeAsync } = audio();
  // iPhones refuse to record without `allowsRecording`, and playing turns it off (sound.ts). Android
  // doesn't look at it.
  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
  });
  removeLeftovers();
  // The native class takes the phone's options at the top level (expo-audio's own hook does the
  // same with createRecordingOptions, which it does not export).
  const recorder = new AudioModule.AudioRecorder(OPTIONS as never);
  await recorder.prepareToRecordAsync();
  recorder.record();

  let state: 'running' | 'paused' | 'ended' = 'running';
  const interrupt = () => {
    if (state !== 'running') return;
    state = 'paused';
    try {
      // expo-audio has paused it too, but would go on by itself when the app is back: nobody
      // should be recorded without having pressed a button.
      recorder.pause();
    } catch {
      // Paused already.
    }
    events.onInterrupted();
  };
  const app = AppState.addEventListener('change', (next) => {
    if (next === 'background') interrupt();
  });
  const status = recorder.addListener('recordingStatusUpdate', (update) => {
    if (update.hasError && state !== 'ended') events.onLost();
  });
  const end = () => {
    state = 'ended';
    app.remove();
    status.remove();
  };

  return {
    pause: () => {
      recorder.pause();
      state = 'paused';
    },
    resume: async () => {
      recorder.record();
      state = 'running';
    },
    read: () => {
      const { durationMillis, metering } = recorder.getStatus();
      return { ms: durationMillis, level: state === 'running' ? levelOf(metering) : 0 };
    },
    stop: async () => {
      const durationMs = recorder.getStatus().durationMillis;
      end();
      const { uri } = recorder;
      try {
        await recorder.stop();
        if (!uri || !(new File(uri).size > 0)) throw new Error('nothing recorded');
        return { uri, mime: 'audio/mp4', durationMs };
      } finally {
        recorder.release();
      }
    },
    cancel: () => {
      end();
      const { uri } = recorder;
      recorder
        .stop()
        .catch(() => undefined)
        .finally(() => {
          recorder.release();
          try {
            if (uri) new File(uri).delete();
          } catch {
            // Nothing was written.
          }
        });
    },
  };
}
