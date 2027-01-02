import { BAR_COUNT, decibels, levelOf, pushLevel } from './levels';
import { clock, lengthClock, secondsLeft, spokenTime, voiceFileName } from './voice-time';

describe('times of a voice note', () => {
  it('counts up like a clock', () => {
    expect([0, 999, 18_000, 65_400, 300_000].map(clock)).toEqual([
      '0:00',
      '0:00',
      '0:18',
      '1:05',
      '5:00',
    ]);
  });

  it('never calls a voice note 0:00 long', () => {
    expect(lengthClock(600)).toBe('0:01');
    expect(lengthClock(22_600)).toBe('0:23');
  });

  it('is spoken in minutes and seconds', () => {
    expect(spokenTime(0)).toBe('0 seconds');
    expect(spokenTime(1000)).toBe('1 second');
    expect(spokenTime(60_000)).toBe('1 minute');
    expect(spokenTime(125_000)).toBe('2 minutes 5 seconds');
  });

  it('counts down only in the last 30 seconds', () => {
    expect(secondsLeft(200_000)).toBeNull();
    expect(secondsLeft(270_000)).toBe(30);
    expect(secondsLeft(299_500)).toBe(1);
    expect(secondsLeft(301_000)).toBe(0);
  });

  it('names the file by its date and what is in it', () => {
    const at = new Date(2027, 0, 1, 15, 4);
    expect(voiceFileName(at, 'audio/mp4')).toBe('Voice note 2027-01-01 1504.m4a');
    expect(voiceFileName(at, 'audio/webm')).toBe('Voice note 2027-01-01 1504.webm');
  });
});

describe('level bars', () => {
  it('turns loudness into 0 to 1', () => {
    expect([0, -25, -50, -160].map(levelOf)).toEqual([1, 0.5, 0, 0]);
    expect(levelOf(undefined)).toBe(0);
  });

  it('measures samples', () => {
    expect(decibels(new Float32Array(8).fill(1))).toBeCloseTo(0);
    expect(decibels(new Float32Array(8).fill(0.1))).toBeCloseTo(-20);
    expect(levelOf(decibels(new Float32Array(8)))).toBe(0);
  });

  it('keeps the newest', () => {
    const levels = Array.from({ length: BAR_COUNT + 5 }, (_, i) => i).reduce<number[]>(
      (all, level) => pushLevel(all, level),
      [],
    );
    expect(levels).toHaveLength(BAR_COUNT);
    expect(levels.at(-1)).toBe(BAR_COUNT + 4);
  });
});
