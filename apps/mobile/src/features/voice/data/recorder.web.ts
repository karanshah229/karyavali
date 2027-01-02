import { finishRecording, preloadFinisher } from './finish-recording.web';
import { NoMicrophone, type LiveRecorder, type RecorderEvents } from './recorder-types';
import { decibels, levelOf } from '../domain/levels';

import type { MicPermission } from '../domain/recording';

export { NoMicrophone, type LiveRecorder, type RecorderEvents };

/**
 * Recording in browsers (KD-87) with their own MediaRecorder: AAC where the browser can (Chrome
 * from 126, Safari), else Opus (Firefox), then put into an MP4 file (finish-recording.web.ts).
 */
const FORMATS = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
];

export function voiceSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

export function prepareRecorder(): void {
  preloadFinisher();
}

export async function micPermission(): Promise<MicPermission> {
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'refused' : 'ask';
  } catch {
    // Older Firefox and Safari don't say.
    return 'ask';
  }
}

const openMicrophone = () =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

/** What getUserMedia says went wrong. */
function problemOf(error: unknown): MicPermission | 'missing' | 'other' {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'refused';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'other';
}

/** The microphone that the question opened: the recording starts with it. */
let opened: MediaStream | null = null;
const release = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

export async function askForMic(): Promise<MicPermission> {
  try {
    release(opened);
    opened = await openMicrophone();
    return 'granted';
  } catch (error) {
    const problem = problemOf(error);
    if (problem === 'missing') throw new NoMicrophone();
    if (problem === 'refused') return 'refused';
    throw error;
  }
}

export async function startRecorder(events: RecorderEvents): Promise<LiveRecorder> {
  let stream = opened;
  opened = null;
  if (!stream?.active)
    stream = await openMicrophone().catch((error: unknown) => {
      throw problemOf(error) === 'missing' ? new NoMicrophone() : error;
    });
  const microphone = stream;
  const [track] = microphone.getAudioTracks();

  const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
  const recorder = new MediaRecorder(microphone, { mimeType, audioBitsPerSecond: 32000 });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', ({ data }) => {
    if (data.size > 0) chunks.push(data);
  });

  // The level only: without it (or without sound in this page) the recording is the same.
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  context.createMediaStreamSource(microphone).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  let recorded = 0;
  let since: number | null = null;
  const elapsed = () => recorded + (since === null ? 0 : performance.now() - since);
  const hold = () => {
    recorded = elapsed();
    since = null;
  };

  const stopped = new Promise<void>((resolve) =>
    recorder.addEventListener('stop', () => resolve(), { once: true }),
  );
  const interrupt = () => {
    if (recorder.state !== 'recording') return;
    recorder.pause();
    hold();
    events.onInterrupted();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') interrupt();
  };
  const onEnded = () => {
    hold();
    events.onLost();
  };
  document.addEventListener('visibilitychange', onHidden);
  // Safari mutes the microphone during a call; unplugged, it ends.
  track?.addEventListener('mute', interrupt);
  track?.addEventListener('ended', onEnded);
  const end = () => {
    hold();
    document.removeEventListener('visibilitychange', onHidden);
    track?.removeEventListener('mute', interrupt);
    track?.removeEventListener('ended', onEnded);
    if (recorder.state !== 'inactive') recorder.stop();
    void context.close().catch(() => undefined);
  };

  // In pieces: what was recorded is here already if the microphone goes away.
  recorder.start(1000);
  since = performance.now();

  return {
    pause: () => {
      if (recorder.state === 'recording') recorder.pause();
      hold();
    },
    resume: async () => {
      if (recorder.state !== 'paused') throw new Error('the microphone is gone');
      recorder.resume();
      since = performance.now();
    },
    read: () => {
      if (since === null) return { ms: recorded, level: 0 };
      analyser.getFloatTimeDomainData(samples);
      return { ms: elapsed(), level: levelOf(decibels(samples)) };
    },
    stop: async () => {
      const running = recorder.state !== 'inactive';
      end();
      if (running) await stopped;
      release(microphone);
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
      if (blob.size === 0) throw new Error('nothing recorded');
      return finishRecording(blob, recorded);
    },
    cancel: () => {
      end();
      release(microphone);
      chunks.length = 0;
    },
  };
}
