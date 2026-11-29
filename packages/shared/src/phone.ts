/**
 * Phone number helpers: normalise to E.164, validate, mask.
 *
 * No libphonenumber on purpose (zero runtime deps). India (+91) gets strict
 * rules because it is the default market; other countries get the generic
 * E.164 shape check (country code + up to 15 digits in total).
 */

export const DEFAULT_COUNTRY_CODE = '91';

const E164_RE = /^\+[1-9]\d{6,14}$/;
const SEPARATORS_RE = /[\s\-().\u00a0\u2010-\u2015/]/g;

/**
 * ITU-T E.164 country calling codes that are one or two digits long. Every
 * other code is three digits. The set is prefix-free, so the country code of
 * any E.164 number can be read greedily.
 */
const ONE_DIGIT_CODES = new Set(['1', '7']);
const TWO_DIGIT_CODES = new Set([
  '20',
  '27',
  '30',
  '31',
  '32',
  '33',
  '34',
  '36',
  '39',
  '40',
  '41',
  '43',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  '51',
  '52',
  '53',
  '54',
  '55',
  '56',
  '57',
  '58',
  '60',
  '61',
  '62',
  '63',
  '64',
  '65',
  '66',
  '81',
  '82',
  '84',
  '86',
  '90',
  '91',
  '92',
  '93',
  '94',
  '95',
  '98',
]);

/** Split an E.164 number into country code and national number (digits only). */
export function splitE164(e164: string): { countryCode: string; national: string } | null {
  if (!E164_RE.test(e164)) return null;
  const digits = e164.slice(1);
  let ccLength = 3;
  if (ONE_DIGIT_CODES.has(digits.slice(0, 1))) ccLength = 1;
  else if (TWO_DIGIT_CODES.has(digits.slice(0, 2))) ccLength = 2;
  return { countryCode: digits.slice(0, ccLength), national: digits.slice(ccLength) };
}

/** True if `value` is a well-formed E.164 number we accept (stricter for +91). */
export function isValidE164(value: string): boolean {
  const parts = splitE164(value);
  if (!parts) return false;
  if (parts.national.length < 4) return false;
  if (parts.countryCode === '91') return /^[1-9]\d{9}$/.test(parts.national);
  return true;
}

/**
 * Normalise user or address-book input to E.164, or null if it cannot be.
 *
 * - "+91 98765 43210", "0091-98765-43210" -> "+919876543210"
 * - "098765 43210" or "9876543210" -> default country code is added
 * - "919876543210" (12 digits, starts with 91, India default) -> "+919876543210"
 */
export function normalizePhone(
  input: string,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(SEPARATORS_RE, '');
  let candidate: string;
  if (cleaned.startsWith('+')) {
    candidate = cleaned;
  } else if (cleaned.startsWith('00')) {
    candidate = `+${cleaned.slice(2)}`;
  } else if (/^\d+$/.test(cleaned)) {
    candidate = nationalToE164(cleaned, defaultCountryCode);
  } else {
    return null;
  }
  if (!/^\+\d+$/.test(candidate)) return null;
  return isValidE164(candidate) ? candidate : null;
}

function nationalToE164(digits: string, cc: string): string {
  if (cc === '91') {
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
    return `+91${digits}`;
  }
  // Generic: drop a single trunk prefix "0".
  return `+${cc}${digits.startsWith('0') ? digits.slice(1) : digits}`;
}

/** Number of national digits left visible by {@link maskPhone}. */
export const MASK_VISIBLE_DIGITS = 5;

/**
 * Mask a number for display: country code plus the first five national digits,
 * the rest replaced by X. "+919876543210" -> "+91 98765-XXXXX". If the national
 * number has five or fewer digits, all of them are masked. Returns "" for
 * input that is not E.164.
 */
export function maskPhone(e164: string): string {
  const parts = splitE164(e164);
  if (!parts) return '';
  const { countryCode, national } = parts;
  if (national.length <= MASK_VISIBLE_DIGITS)
    return `+${countryCode} ${'X'.repeat(national.length)}`;
  const visible = national.slice(0, MASK_VISIBLE_DIGITS);
  const hidden = 'X'.repeat(national.length - MASK_VISIBLE_DIGITS);
  return `+${countryCode} ${visible}-${hidden}`;
}
