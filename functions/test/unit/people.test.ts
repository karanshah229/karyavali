import { afterEach, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { phoneHmacSecret, TEST_PHONE_HMAC_SECRET } from '../../src/config';
import { valuesEqual } from '../../src/lib/equality';
import { phoneKey } from '../../src/lib/phoneKey';
import { planClaim } from '../../src/people/claim';
import { sameProjection, toPublicFields } from '../../src/people/projection';
import { parseMatchContacts, parsePhoneArg, parseProfileUpdate } from '../../src/people/validate';

describe('phoneKey', () => {
  it('is HMAC-SHA256 hex and depends on the secret', () => {
    const k = phoneKey('+919876543210', 's1');
    expect(k).toBe(createHmac('sha256', 's1').update('+919876543210').digest('hex'));
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(phoneKey('+919876543210', 's2')).not.toBe(k);
    expect(phoneKey('+919876543211', 's1')).not.toBe(k);
  });
  it('refuses an empty secret', () => {
    expect(() => phoneKey('+919876543210', '')).toThrow();
  });
});

describe('phoneHmacSecret', () => {
  const prev = process.env.FUNCTIONS_EMULATOR;
  afterEach(() => {
    if (prev === undefined) delete process.env.FUNCTIONS_EMULATOR;
    else process.env.FUNCTIONS_EMULATOR = prev;
  });
  it('uses the test secret only in the emulator', () => {
    delete process.env.PHONE_HMAC_SECRET;
    process.env.FUNCTIONS_EMULATOR = 'true';
    expect(phoneHmacSecret()).toBe(TEST_PHONE_HMAC_SECRET);
    delete process.env.FUNCTIONS_EMULATOR;
    expect(() => phoneHmacSecret()).toThrow(/not configured/);
  });
  it('prefers the configured secret', () => {
    process.env.PHONE_HMAC_SECRET = 'real';
    try {
      expect(phoneHmacSecret()).toBe('real');
    } finally {
      delete process.env.PHONE_HMAC_SECRET;
    }
  });
});

describe('planClaim (custom claim pid source)', () => {
  it('creates when no person exists', () => {
    expect(planClaim(null, 'uid1')).toEqual({ action: 'create' });
  });
  it('activates a dormant person, keeping the personId', () => {
    expect(
      planClaim({ personId: 'p1', person: { state: 'dormant', authUid: null } }, 'uid1'),
    ).toEqual({ action: 'activate', personId: 'p1' });
  });
  it('is a no-op on a retried sign-up', () => {
    expect(
      planClaim({ personId: 'p1', person: { state: 'active', authUid: 'uid1' } }, 'uid1'),
    ).toEqual({ action: 'noop', personId: 'p1' });
  });
  it('relinks an active person to a new auth account', () => {
    expect(
      planClaim({ personId: 'p1', person: { state: 'active', authUid: 'old' } }, 'uid2'),
    ).toEqual({ action: 'relink', personId: 'p1', previousUid: 'old' });
    expect(planClaim({ personId: 'p1', person: { state: 'active' } }, 'uid2')).toEqual({
      action: 'relink',
      personId: 'p1',
      previousUid: null,
    });
  });
});

describe('projection', () => {
  it('exposes only public fields with a masked phone', () => {
    const pub = toPublicFields({
      state: 'active',
      displayName: 'Asha',
      avatarUrl: 'https://x/y.png',
      phoneE164: '+919876543210',
    });
    expect(pub).toEqual({
      state: 'active',
      displayName: 'Asha',
      avatarUrl: 'https://x/y.png',
      phoneMasked: '+91 98765-XXXXX',
    });
    expect(Object.keys(pub)).not.toContain('phoneE164');
  });
  it('normalises empty values', () => {
    expect(
      toPublicFields({
        state: 'dormant',
        displayName: '  ',
        avatarUrl: '',
        phoneE164: '+919876543210',
      }),
    ).toMatchObject({ displayName: null, avatarUrl: null, state: 'dormant' });
    expect(toPublicFields({ state: 'weird' as 'active', phoneE164: '+919876543210' }).state).toBe(
      'dormant',
    );
  });
  it('detects unchanged projections', () => {
    const next = toPublicFields({ state: 'active', displayName: 'A', phoneE164: '+919876543210' });
    expect(sameProjection({ ...next }, next)).toBe(true);
    expect(sameProjection({ ...next, displayName: 'B' }, next)).toBe(false);
    expect(
      sameProjection({ state: 'active', phoneMasked: next.phoneMasked, displayName: 'A' }, next),
    ).toBe(true);
    expect(sameProjection(undefined, next)).toBe(false);
  });
});

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
};

describe('parseMatchContacts', () => {
  it('dedupes valid input', () => {
    expect(
      parseMatchContacts({ phones: ['+919876543210', '+919876543210', '98765 43211'] }),
    ).toEqual(['+919876543210', '98765 43211']);
    expect(parseMatchContacts({ phones: [] })).toEqual([]);
  });
  it('rejects bad shapes and oversized batches', () => {
    expect(codeOf(() => parseMatchContacts(null))).toBe('invalid-argument');
    expect(codeOf(() => parseMatchContacts({ phones: 'x' }))).toBe('invalid-argument');
    expect(codeOf(() => parseMatchContacts({ phones: [1] }))).toBe('invalid-argument');
    expect(codeOf(() => parseMatchContacts({ phones: ['9'.repeat(41)] }))).toBe('invalid-argument');
    expect(
      codeOf(() =>
        parseMatchContacts({ phones: Array.from({ length: 501 }, (_, i) => String(i)) }),
      ),
    ).toBe('invalid-argument');
    expect(
      parseMatchContacts({ phones: Array.from({ length: 500 }, (_, i) => String(i)) }),
    ).toHaveLength(500);
  });
});

describe('parsePhoneArg', () => {
  it('normalises to E.164', () => {
    expect(parsePhoneArg({ phone: '098765 43210' })).toBe('+919876543210');
  });
  it('rejects invalid numbers', () => {
    expect(codeOf(() => parsePhoneArg({ phone: '123' }))).toBe('invalid-argument');
    expect(codeOf(() => parsePhoneArg({}))).toBe('invalid-argument');
    expect(codeOf(() => parsePhoneArg([]))).toBe('invalid-argument');
  });
});

describe('parseProfileUpdate', () => {
  it('accepts and cleans fields', () => {
    expect(
      parseProfileUpdate({
        displayName: '  Asha   Rao ',
        avatarUrl: null,
        theme: 'dark',
        locale: 'en-IN',
      }),
    ).toEqual({ displayName: 'Asha Rao', avatarUrl: null, theme: 'dark', locale: 'en' });
    expect(parseProfileUpdate({ avatarUrl: 'https://example.com/a.png' })).toEqual({
      avatarUrl: 'https://example.com/a.png',
    });
  });
  it.each([
    [null],
    [{}],
    [{ nope: 1 }],
    [{ displayName: 5 }],
    [{ displayName: '   ' }],
    [{ displayName: 'x'.repeat(61) }],
    [{ avatarUrl: 'http://insecure' }],
    [{ avatarUrl: 3 }],
    [{ theme: 'neon' }],
    [{ locale: 'english!' }],
    [{ locale: 'es' }],
    [{ locale: 'hi!' }],
  ])('rejects %j', (input) => {
    expect(codeOf(() => parseProfileUpdate(input))).toBe('invalid-argument');
  });
});

describe('valuesEqual', () => {
  it('handles primitives, NaN, arrays, objects and mismatched kinds', () => {
    expect(valuesEqual(1, 1)).toBe(true);
    expect(valuesEqual(Number.NaN, Number.NaN)).toBe(true);
    expect(valuesEqual(1, '1')).toBe(false);
    expect(valuesEqual(null, undefined)).toBe(true);
    expect(valuesEqual(null, 0)).toBe(false);
    expect(valuesEqual([1, [2]], [1, [2]])).toBe(true);
    expect(valuesEqual([1], [1, 2])).toBe(false);
    expect(valuesEqual([1], { 0: 1 })).toBe(false);
    expect(valuesEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(valuesEqual(new Date(1), new Date(1))).toBe(false);
    const eq = { isEqual: () => true };
    expect(valuesEqual(eq, { isEqual: () => true })).toBe(true);
    expect(valuesEqual({ a: 1 }, eq)).toBe(false);
  });
});
