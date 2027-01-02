import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as React from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import { VOICE_MAX_MS } from '@karyavali/shared';

import { discardCopy } from '@/features/media-edit';
import { fmt } from '@/i18n';

import { stopPlayback } from '../data/playback';
import {
  askForMic,
  micPermission,
  NoMicrophone,
  prepareRecorder,
  startRecorder,
  type LiveRecorder,
} from '../data/recorder';
import { pushLevel } from '../domain/levels';
import {
  FIRST_STATE,
  nextRecording,
  SHORTEST_MS,
  type MicPermission,
  type RecordingEvent,
  type RecordingState,
} from '../domain/recording';
import { spokenTime } from '../domain/voice-time';
import { VS } from '../strings';

/** The voice note that is not added yet, for playback.ts. */
export const DRAFT_ID = 'voice-draft';

const TICK_MS = 100;
const KEEP_AWAKE = 'voice-recorder';
const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

/** The recorder of one sheet (KD-87): asks for the microphone, records, and throws away. */
export function useVoiceRecorder() {
  const [state, setState] = React.useState<RecordingState>(FIRST_STATE);
  const [ms, setMs] = React.useState(0);
  const [levels, setLevels] = React.useState<number[]>([]);
  const [full, setFull] = React.useState(false);

  // Taps, timers and the system all change it, also between two renders.
  const current = React.useRef(state);
  const live = React.useRef<LiveRecorder | null>(null);
  const gone = React.useRef(false);
  const send = React.useCallback((event: RecordingEvent): boolean => {
    const next = nextRecording(current.current, event);
    const changed = next !== current.current;
    current.current = next;
    if (changed && !gone.current) setState(next);
    return changed;
  }, []);

  const stop = React.useCallback(
    async (atTheLimit = false) => {
      const recorder = live.current;
      if (!recorder || !send({ type: 'stopping' })) return;
      live.current = null;
      const length = recorder.read().ms;
      setMs(length);
      setFull(atTheLimit);
      if (length < SHORTEST_MS) {
        recorder.cancel();
        send({ type: 'failed', problem: 'too_short' });
        return;
      }
      try {
        const made = await recorder.stop();
        const recording = { ...made, durationMs: Math.min(VOICE_MAX_MS, made.durationMs) };
        if (gone.current) discardCopy(recording.uri);
        else if (send({ type: 'saved', recording }))
          say(fmt(VS.said.stopped, { length: spokenTime(recording.durationMs) }));
      } catch (error) {
        console.warn('[karyavali] voice note not saved', error);
        send({ type: 'failed', problem: 'not_saved' });
      }
    },
    [send],
  );

  const begin = React.useCallback(async () => {
    setMs(0);
    setLevels([]);
    setFull(false);
    stopPlayback();
    try {
      const recorder = await startRecorder({
        onInterrupted: () => {
          if (send({ type: 'paused', interrupted: true })) say(VS.said.paused);
        },
        onLost: () => void stop(),
      });
      if (gone.current) {
        recorder.cancel();
        return;
      }
      live.current = recorder;
      send({ type: 'started' });
      void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light);
      say(VS.said.started);
    } catch (error) {
      console.warn('[karyavali] voice note not started', error);
      send({
        type: 'failed',
        problem: error instanceof NoMicrophone ? 'no_microphone' : 'not_started',
      });
    }
  }, [send, stop]);

  /** Looks up or asks for the microphone, and starts when it may be used. */
  const permit = React.useCallback(
    async (find: () => Promise<MicPermission>) => {
      let value: MicPermission;
      try {
        value = await find();
      } catch (error) {
        send({
          type: 'failed',
          problem: error instanceof NoMicrophone ? 'no_microphone' : 'not_started',
        });
        return;
      }
      if (!gone.current && send({ type: 'permission', value }) && value === 'granted')
        await begin();
    },
    [begin, send],
  );

  React.useEffect(() => {
    gone.current = false;
    prepareRecorder();
    void permit(micPermission);
    return () => {
      gone.current = true;
      live.current?.cancel();
      live.current = null;
      stopPlayback(DRAFT_ID);
    };
  }, [permit]);

  const { phase } = state;
  React.useEffect(() => {
    if (phase !== 'recording') return;
    // With the screen off the app is in the background, and that pauses the recording.
    activateKeepAwakeAsync(KEEP_AWAKE).catch(() => undefined);
    const timer = setInterval(() => {
      const recorder = live.current;
      if (!recorder) return;
      const now = recorder.read();
      setMs(Math.min(VOICE_MAX_MS, now.ms));
      setLevels((before) => pushLevel(before, now.level));
      if (now.ms >= VOICE_MAX_MS) void stop(true);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      void Promise.resolve(deactivateKeepAwake(KEEP_AWAKE)).catch(() => undefined);
    };
  }, [phase, stop]);

  // Back from the settings with the microphone on: a button starts it, not the coming back.
  React.useEffect(() => {
    if (phase !== 'refused') return;
    const app = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      micPermission().then(
        (value) => value !== 'refused' && send({ type: 'permission', value: 'ask' }),
        () => undefined,
      );
    });
    return () => app.remove();
  }, [phase, send]);

  const pause = () => {
    if (!send({ type: 'paused', interrupted: false })) return;
    live.current?.pause();
    say(VS.said.paused);
  };
  const resume = async () => {
    try {
      await live.current?.resume();
      if (send({ type: 'resumed' })) say(VS.said.resumed);
    } catch {
      // The microphone is gone: what there is can still be kept.
      await stop();
    }
  };
  const again = () => {
    const { current: now } = current;
    if (now.phase === 'ready') {
      stopPlayback(DRAFT_ID);
      discardCopy(now.recording.uri);
    }
    if (send({ type: 'again' })) void begin();
  };

  return {
    state,
    ms,
    levels,
    /** It was ended by the limit of 5 minutes. */
    full,
    allow: () => void permit(askForMic),
    pause,
    resume: () => void resume(),
    stop: () => void stop(),
    again,
  };
}
