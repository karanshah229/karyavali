import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { create } from 'zustand';

import { openSound } from './sound';

import type { Sound } from './sound-types';

/**
 * Playing voice notes (KD-87): one at a time in the whole app, and only after someone pressed play.
 * Every row reads its own part of this store.
 */
export type PlayProblem = 'offline' | 'not_there' | 'failed';
type Playback = {
  /** The voice note that plays, or was paused; null: none. */
  id: string | null;
  playing: boolean;
  /** Being fetched. */
  loading: boolean;
  ms: number;
  problem: PlayProblem | null;
};

const NOTHING: Playback = { id: null, playing: false, loading: false, ms: 0, problem: null };
export const usePlayback = create<Playback>()(() => NOTHING);

export class CannotPlay extends Error {
  constructor(readonly problem: PlayProblem) {
    super(problem);
  }
}

/** Where the sound is: a file here, or an address to fetch. Throws `CannotPlay`. */
export type FindSound = () => Promise<string>;

let sound: Sound | null = null;
/** Counts up with every voice note that is opened or closed: an answer that comes late is dropped. */
let turn = 0;

const KEEP_AWAKE = 'voice-note';
/** With the screen off the app is in the background, where nothing plays. */
function keepAwake(on: boolean): void {
  if (on) activateKeepAwakeAsync(KEEP_AWAKE).catch(() => undefined);
  else void Promise.resolve(deactivateKeepAwake(KEEP_AWAKE)).catch(() => undefined);
}
usePlayback.subscribe((now, before) => {
  if (now.playing !== before.playing) keepAwake(now.playing);
});

function close(): void {
  turn += 1;
  sound?.close();
  sound = null;
}

/** Ends playing: another one starts, a recording starts, or its row is gone. */
export function stopPlayback(id?: string): void {
  if (id !== undefined && usePlayback.getState().id !== id) return;
  close();
  usePlayback.setState(NOTHING);
}

async function open(id: string, find: FindSound, from: number): Promise<void> {
  close();
  const mine = turn;
  usePlayback.setState({ id, playing: false, loading: true, ms: from, problem: null });
  const fail = (problem: PlayProblem) => {
    if (mine !== turn) return;
    close();
    usePlayback.setState({ playing: false, loading: false, problem });
  };
  try {
    const uri = await find();
    if (mine !== turn) return;
    sound = openSound(uri, {
      onProgress: (ms, playing) => {
        // Before the first sound the player says 0, also when it starts further on.
        if (!playing && usePlayback.getState().loading) return;
        usePlayback.setState({ ms, playing, loading: false });
      },
      onEnded: () => {
        close();
        usePlayback.setState({ ...NOTHING, id });
      },
      onFailed: () => fail('failed'),
    });
    if (from > 0) sound.seek(from);
    sound.play();
  } catch (error) {
    fail(error instanceof CannotPlay ? error.problem : 'failed');
  }
}

/** The play button: play, pause, go on. */
export function togglePlayback(id: string, find: FindSound): void {
  const now = usePlayback.getState();
  if (now.id !== id || !sound) {
    if (now.id === id && now.loading) stopPlayback();
    else void open(id, find, now.id === id ? now.ms : 0);
  } else if (now.playing) sound.pause();
  else sound.play();
}

/** The position bar. Nothing starts to play by it. */
export function seekPlayback(id: string, ms: number): void {
  if (usePlayback.getState().id !== id) {
    close();
    usePlayback.setState({ ...NOTHING, id, ms });
    return;
  }
  sound?.seek(ms);
  usePlayback.setState({ ms, problem: null });
}
