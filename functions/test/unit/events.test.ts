import { describe, expect, it, vi } from 'vitest';
import { EVENT_MAX_AGE_MS, isRetryable, retried, Steps, untilSettled } from '../../src/lib/events';

const coded = (code: number | string) => Object.assign(new Error('x'), { code });
const event = (ageMs = 0) => ({ id: 'e', time: new Date(Date.now() - ageMs).toISOString() });

describe('isRetryable', () => {
  it('contention, time-outs, a missing document and unknown errors may pass', () => {
    for (const code of [1, 2, 4, 5, 6, 8, 10, 13, 14, 16, 'ECONNRESET'])
      expect(isRetryable(coded(code))).toBe(true);
    expect(isRetryable(new Error('x'))).toBe(true);
    expect(isRetryable(undefined)).toBe(true);
    expect(isRetryable(new TypeError('fetch failed', { cause: new Error('reset') }))).toBe(true);
  });
  it('a wrong request or a bug does not', () => {
    for (const code of [3, 7, 9, 11, 12]) expect(isRetryable(coded(code))).toBe(false);
    expect(isRetryable(new TypeError('x is undefined'))).toBe(false);
    expect(isRetryable(new RangeError('x'))).toBe(false);
  });
});

describe('retried', () => {
  it('throws what may pass and ends the rest', async () => {
    await expect(retried('t', () => Promise.reject(coded(10)))(event())).rejects.toThrow();
    await expect(retried('t', () => Promise.reject(coded(3)))(event())).resolves.toBeUndefined();
  });
  it('leaves events older than an hour alone', async () => {
    const work = vi.fn(() => Promise.resolve());
    await retried('t', work)(event(EVENT_MAX_AGE_MS + 1000));
    expect(work).not.toHaveBeenCalled();
    await retried('t', work)(event(EVENT_MAX_AGE_MS - 60_000));
    expect(work).toHaveBeenCalledOnce();
  });
});

describe('Steps', () => {
  it('runs every step, then throws the error that may pass', async () => {
    const steps = new Steps({});
    const last = vi.fn(() => Promise.resolve());
    await steps.run('a', () => Promise.reject(coded(3)));
    await steps.run('b', () => Promise.reject(coded(10)));
    await steps.run('c', last);
    expect(last).toHaveBeenCalledOnce();
    expect(() => {
      steps.finish();
    }).toThrow(expect.objectContaining({ code: 10 }) as Error);
  });
  it('is quiet when all went well', () => {
    expect(() => {
      new Steps({}).finish();
    }).not.toThrow();
  });
});

it('untilSettled repeats while something changes, and not for ever', async () => {
  let left = 3;
  expect(await untilSettled(() => Promise.resolve(left-- > 0))).toBe(true);
  expect(left).toBe(-1);
  const always = vi.fn(() => Promise.resolve(true));
  await untilSettled(always);
  expect(always).toHaveBeenCalledTimes(10);
});
