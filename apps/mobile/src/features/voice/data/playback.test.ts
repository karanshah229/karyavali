import { CannotPlay, seekPlayback, stopPlayback, togglePlayback, usePlayback } from './playback';

import type { SoundEvents } from './sound-types';

type Fake = { uri: string; events: SoundEvents; seek: jest.Mock; close: jest.Mock };
const mockOpened: Fake[] = [];
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock('./sound', () => ({
  openSound: (uri: string, events: SoundEvents) => {
    const fake = { uri, events, seek: jest.fn(), close: jest.fn() };
    mockOpened.push(fake);
    return {
      ...fake,
      play: () => events.onProgress(0, true),
      pause: () => events.onProgress(1000, false),
    };
  },
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const at = (uri: string) => async () => uri;
const last = () => mockOpened.at(-1) as Fake;
const state = () => usePlayback.getState();

beforeEach(() => {
  stopPlayback();
  mockOpened.length = 0;
});

describe('playing voice notes (KD-87)', () => {
  it('plays, pauses and goes on with the same sound', async () => {
    togglePlayback('a', at('one'));
    expect(state()).toMatchObject({ id: 'a', loading: true, playing: false });
    await settle();
    expect(state()).toMatchObject({ playing: true, loading: false });
    togglePlayback('a', at('one'));
    expect(state()).toMatchObject({ playing: false, ms: 1000 });
    togglePlayback('a', at('one'));
    expect(state().playing).toBe(true);
    expect(mockOpened).toHaveLength(1);
  });

  it('plays one at a time', async () => {
    togglePlayback('a', at('one'));
    await settle();
    const first = last();
    togglePlayback('b', at('two'));
    expect(first.close).toHaveBeenCalled();
    await settle();
    expect(state()).toMatchObject({ id: 'b', playing: true });
  });

  it('drops a sound that was found after another one was asked for', async () => {
    let found: (uri: string) => void = () => undefined;
    togglePlayback('a', () => new Promise((resolve) => (found = resolve)));
    togglePlayback('b', at('two'));
    found('one');
    await settle();
    expect(mockOpened.map(({ uri }) => uri)).toEqual(['two']);
  });

  it('starts where the bar was put, and the bar starts nothing', async () => {
    seekPlayback('a', 9000);
    expect(state()).toMatchObject({ id: 'a', ms: 9000, playing: false });
    expect(mockOpened).toHaveLength(0);
    togglePlayback('a', at('one'));
    await settle();
    expect(last().seek).toHaveBeenCalledWith(9000);
  });

  it('goes back to the start at the end', async () => {
    togglePlayback('a', at('one'));
    await settle();
    last().events.onEnded();
    expect(state()).toMatchObject({ id: 'a', ms: 0, playing: false });
  });

  it('says why it cannot play, and can be tried again', async () => {
    togglePlayback('a', () => Promise.reject(new CannotPlay('offline')));
    await settle();
    expect(state()).toMatchObject({ problem: 'offline', loading: false });
    togglePlayback('a', at('one'));
    await settle();
    expect(state()).toMatchObject({ problem: null, playing: true });
    last().events.onFailed();
    expect(state()).toMatchObject({ problem: 'failed', playing: false });
  });

  it('stops only the one that is meant', async () => {
    togglePlayback('a', at('one'));
    await settle();
    stopPlayback('b');
    expect(state().playing).toBe(true);
    stopPlayback('a');
    expect(state().id).toBeNull();
  });
});
