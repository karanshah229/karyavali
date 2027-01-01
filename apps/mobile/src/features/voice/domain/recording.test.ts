import {
  FIRST_STATE,
  hasSomething,
  nextRecording,
  type RecordingEvent,
  type RecordingState,
} from './recording';

const recording = { uri: 'u', mime: 'audio/mp4', durationMs: 2000 };
const run = (events: RecordingEvent[], from: RecordingState = FIRST_STATE) =>
  events.reduce(nextRecording, from);

const START: RecordingEvent[] = [{ type: 'permission', value: 'granted' }, { type: 'started' }];

describe('recorder states (KD-87)', () => {
  it('asks only when the microphone was not allowed yet', () => {
    expect(run([{ type: 'permission', value: 'granted' }]).phase).toBe('starting');
    expect(run([{ type: 'permission', value: 'ask' }]).phase).toBe('ask');
    expect(
      run([
        { type: 'permission', value: 'ask' },
        { type: 'permission', value: 'refused' },
      ]).phase,
    ).toBe('refused');
  });

  it('records, pauses, goes on, stops and is ready to hear', () => {
    const paused = run([...START, { type: 'paused', interrupted: false }]);
    expect(paused).toEqual({ phase: 'paused', interrupted: false });
    const ready = run(
      [{ type: 'resumed' }, { type: 'stopping' }, { type: 'saved', recording }],
      paused,
    );
    expect(ready).toEqual({ phase: 'ready', recording });
    expect(nextRecording(ready, { type: 'again' }).phase).toBe('starting');
  });

  it('keeps a recording that a call interrupted, and it can be stopped from there', () => {
    const paused = run([...START, { type: 'paused', interrupted: true }]);
    expect(paused).toEqual({ phase: 'paused', interrupted: true });
    expect(nextRecording(paused, { type: 'stopping' }).phase).toBe('saving');
  });

  it('ignores what comes too late', () => {
    const saving = run([...START, { type: 'stopping' }]);
    for (const event of [
      { type: 'stopping' },
      { type: 'paused', interrupted: true },
      { type: 'resumed' },
      { type: 'permission', value: 'refused' },
    ] satisfies RecordingEvent[])
      expect(nextRecording(saving, event)).toBe(saving);
    const ready = nextRecording(saving, { type: 'saved', recording });
    expect(nextRecording(ready, { type: 'failed', problem: 'not_saved' })).toBe(ready);
  });

  it('can try again after a problem', () => {
    const failed = run([
      { type: 'permission', value: 'granted' },
      { type: 'failed', problem: 'not_started' },
    ]);
    expect(failed).toEqual({ phase: 'failed', problem: 'not_started' });
    expect(nextRecording(failed, { type: 'again' }).phase).toBe('starting');
  });

  it('knows when closing would lose something', () => {
    expect(hasSomething(run(START))).toBe(true);
    expect(hasSomething({ phase: 'ready', recording })).toBe(true);
    expect(hasSomething({ phase: 'ask' })).toBe(false);
    expect(hasSomething({ phase: 'failed', problem: 'too_short' })).toBe(false);
  });
});
