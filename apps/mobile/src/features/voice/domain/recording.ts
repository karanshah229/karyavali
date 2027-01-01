/**
 * What the recorder sheet shows (KD-87), without any recording in it. Events that don't fit the
 * phase are ignored: a second tap on Stop, or a pause that arrives after it.
 */
export type Recording = { uri: string; mime: string; durationMs: number };
export type MicPermission = 'granted' | 'ask' | 'refused';
export type RecordingProblem = 'no_microphone' | 'not_started' | 'not_saved' | 'too_short';

export type RecordingState =
  | { phase: 'checking' | 'ask' | 'refused' | 'starting' | 'recording' | 'saving' }
  /** `interrupted`: a call, or the app was left. */
  | { phase: 'paused'; interrupted: boolean }
  | { phase: 'ready'; recording: Recording }
  | { phase: 'failed'; problem: RecordingProblem };

export type RecordingEvent =
  | { type: 'permission'; value: MicPermission }
  | { type: 'started' }
  | { type: 'paused'; interrupted: boolean }
  | { type: 'resumed' }
  | { type: 'stopping' }
  | { type: 'saved'; recording: Recording }
  | { type: 'failed'; problem: RecordingProblem }
  | { type: 'again' };

/** Shorter than this is a slip of the finger, and some phones can't save it. */
export const SHORTEST_MS = 500;

export const FIRST_STATE: RecordingState = { phase: 'checking' };

export function nextRecording(state: RecordingState, event: RecordingEvent): RecordingState {
  const { phase } = state;
  switch (event.type) {
    case 'permission':
      if (phase !== 'checking' && phase !== 'ask' && phase !== 'refused') return state;
      return { phase: event.value === 'granted' ? 'starting' : event.value };
    case 'started':
      return phase === 'starting' ? { phase: 'recording' } : state;
    case 'paused':
      return phase === 'recording' ? { phase: 'paused', interrupted: event.interrupted } : state;
    case 'resumed':
      return phase === 'paused' ? { phase: 'recording' } : state;
    case 'stopping':
      return phase === 'recording' || phase === 'paused' ? { phase: 'saving' } : state;
    case 'saved':
      return phase === 'saving' ? { phase: 'ready', recording: event.recording } : state;
    case 'failed':
      return phase === 'ready' ? state : { phase: 'failed', problem: event.problem };
    case 'again':
      return phase === 'ready' || phase === 'failed' ? { phase: 'starting' } : state;
  }
}

/** Closing now would lose something that was said. */
export function hasSomething({ phase }: RecordingState): boolean {
  return phase === 'recording' || phase === 'paused' || phase === 'saving' || phase === 'ready';
}
