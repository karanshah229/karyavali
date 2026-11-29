import { describe, expect, it } from 'vitest';
import { isValidOrderKey, keyBetween, keysBetween } from '../src/ordering';

function expectSorted(keys: string[]): void {
  for (let i = 1; i < keys.length; i++) expect(keys[i - 1]! < keys[i]!).toBe(true);
}

describe('keyBetween', () => {
  it('creates a first key', () => {
    expect(keyBetween(null, null)).toBe('a0');
  });

  it('appends and prepends', () => {
    expect(keyBetween('a0', null)).toBe('a1');
    expect(keyBetween(null, 'a0')).toBe('Zz');
    expect(keyBetween('az', null)).toBe('b00');
    expect(keyBetween(null, 'b00')).toBe('az');
    expect(keyBetween('Zz', null)).toBe('a0');
    expect(keyBetween(null, 'a0V')).toBe('a0');
  });

  it('inserts between neighbours', () => {
    expect(keyBetween('a0', 'a1')).toBe('a0V');
    expect(keyBetween('a0', 'a0V')).toBe('a0G');
    expect(keyBetween('a0V', 'a1')).toBe('a0l');
    expect(keyBetween('a0', 'a2')).toBe('a1');
    expect(keyBetween('a1', 'b00')).toBe('a2');
    expect(keyBetween('az', 'b00')).toBe('azV');
  });

  it('always finds a key strictly between two keys', () => {
    let lo = keyBetween(null, null);
    let hi = keyBetween(lo, null);
    for (let i = 0; i < 300; i++) {
      const mid = keyBetween(lo, hi);
      expect(lo < mid && mid < hi).toBe(true);
      expect(isValidOrderKey(mid)).toBe(true);
      if (i % 2 === 0) lo = mid;
      else hi = mid;
    }
  });

  it('keeps keys short when appending or prepending many times', () => {
    const appended: string[] = [];
    let k: string | null = null;
    for (let i = 0; i < 5000; i++) appended.push((k = keyBetween(k, null)));
    expectSorted(appended);
    expect(k!.length).toBeLessThanOrEqual(4);

    const prepended: string[] = [];
    k = null;
    for (let i = 0; i < 5000; i++) prepended.unshift((k = keyBetween(null, k)));
    expectSorted(prepended);
    expect(k!.length).toBeLessThanOrEqual(4);
  });

  it('rejects bad input', () => {
    expect(() => keyBetween('a1', 'a0')).toThrow(/out of order/);
    expect(() => keyBetween('a0', 'a0')).toThrow(/out of order/);
    expect(() => keyBetween('a10', null)).toThrow(/Invalid/);
    expect(() => keyBetween(null, '')).toThrow(/Invalid/);
    expect(() => keyBetween('a!', null)).toThrow(/Invalid/);
    expect(() => keyBetween('b0', null)).toThrow(/Invalid/);
    expect(() => keyBetween('10', null)).toThrow(/Invalid/);
  });
});

describe('keysBetween', () => {
  it('returns increasing keys inside the range', () => {
    const keys = keysBetween('a0', 'a1', 10);
    expect(keys).toHaveLength(10);
    expectSorted(['a0', ...keys, 'a1']);
  });

  it('handles zero and rejects invalid counts', () => {
    expect(keysBetween(null, null, 0)).toEqual([]);
    expect(() => keysBetween(null, null, -1)).toThrow();
    expect(() => keysBetween(null, null, 1.5)).toThrow();
  });
});

describe('isValidOrderKey', () => {
  it('validates', () => {
    expect(isValidOrderKey('a0')).toBe(true);
    expect(isValidOrderKey('a0V')).toBe(true);
    expect(isValidOrderKey('Zz')).toBe(true);
    expect(isValidOrderKey('')).toBe(false);
    expect(isValidOrderKey('a')).toBe(false);
    expect(isValidOrderKey('a0V0')).toBe(false);
    expect(isValidOrderKey('a-')).toBe(false);
    expect(isValidOrderKey(`A${'0'.repeat(26)}`)).toBe(false);
    expect(isValidOrderKey(5 as unknown as string)).toBe(false);
  });
});
