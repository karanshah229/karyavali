import { describe, expect, it } from 'vitest';
import { isValidE164, maskPhone, normalizePhone, splitE164 } from '../src/phone';

describe('normalizePhone', () => {
  it.each([
    ['+91 98765 43210', '+919876543210'],
    ['+91-98765-43210', '+919876543210'],
    ['(+91) 98765.43210', '+919876543210'],
    ['0091 98765 43210', '+919876543210'],
    ['9876543210', '+919876543210'],
    ['098765 43210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['  +1 (415) 555-2671 ', '+14155552671'],
    ['+44 20 7946 0958', '+442079460958'],
    ['+91 98765 43210', '+919876543210'],
  ])('normalises %j to %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    [''],
    ['   '],
    ['abc'],
    ['+91 12345'],
    ['+91 0876543210'],
    ['98765'],
    ['+0 123456789'],
    ['+1234567890123456'],
    ['98765abc43'],
    ['+91 98765 4321x'],
  ])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('rejects non-string input', () => {
    expect(normalizePhone(42 as unknown as string)).toBeNull();
  });

  it('uses another default country code', () => {
    expect(normalizePhone('07946 095800', '44')).toBe('+447946095800');
    expect(normalizePhone('4155552671', '1')).toBe('+14155552671');
  });
});

describe('isValidE164', () => {
  it('accepts Indian mobiles and landlines with 10 national digits', () => {
    expect(isValidE164('+919876543210')).toBe(true);
    expect(isValidE164('+912212345678')).toBe(true);
  });
  it('rejects wrong Indian lengths', () => {
    expect(isValidE164('+91987654321')).toBe(false);
    expect(isValidE164('+9198765432101')).toBe(false);
  });
  it('accepts generic E.164 and rejects malformed values', () => {
    expect(isValidE164('+14155552671')).toBe(true);
    expect(isValidE164('14155552671')).toBe(false);
    expect(isValidE164('+1415')).toBe(false);
    expect(isValidE164('+355123')).toBe(false);
  });
});

describe('splitE164', () => {
  it('reads one, two and three digit country codes', () => {
    expect(splitE164('+14155552671')).toEqual({ countryCode: '1', national: '4155552671' });
    expect(splitE164('+79161234567')).toEqual({ countryCode: '7', national: '9161234567' });
    expect(splitE164('+919876543210')).toEqual({ countryCode: '91', national: '9876543210' });
    expect(splitE164('+9779812345678')).toEqual({ countryCode: '977', national: '9812345678' });
    expect(splitE164('+35312345678')).toEqual({ countryCode: '353', national: '12345678' });
  });
  it('returns null for non E.164', () => {
    expect(splitE164('9876543210')).toBeNull();
  });
});

describe('maskPhone', () => {
  it('keeps country code and first five national digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91 98765-XXXXX');
    expect(maskPhone('+14155552671')).toBe('+1 41555-XXXXX');
    expect(maskPhone('+9779812345678')).toBe('+977 98123-XXXXX');
  });
  it('masks everything when the national number has five digits or fewer', () => {
    expect(maskPhone('+3551234')).toBe('+355 XXXX');
    expect(maskPhone('+35512345')).toBe('+355 XXXXX');
  });
  it('returns empty string for invalid input', () => {
    expect(maskPhone('hello')).toBe('');
  });
});
