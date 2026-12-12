import {
  AsYouType,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
} from 'libphonenumber-js';

import { DEFAULT_COUNTRY_CODE, isValidE164, maskPhone, normalizePhone } from '@karyavali/shared';

import { COUNTRY_ROWS } from './countries.data';
import { simCountryIso } from './notify-native';

export { DEFAULT_COUNTRY_CODE, isValidE164, maskPhone, normalizePhone };

export type Country = { region: string; name: string; callingCode: string };

export const COUNTRIES: readonly Country[] = COUNTRY_ROWS.map(([region, name, callingCode]) => ({
  region,
  name,
  callingCode,
}));

const BY_REGION = new Map(COUNTRIES.map((c) => [c.region, c]));

export const INDIA: Country = BY_REGION.get('IN') ?? {
  region: 'IN',
  name: 'India',
  callingCode: '91',
};

/**
 * Region (ISO 3166-1 alpha-2) for reading a local number without a "+" code (address-book
 * numbers, typed numbers): the SIM country, else the mobile network's country, else India.
 * Never the device locale: an Indian owner with the phone in English (United States) must not
 * have "98765 43210" read as +1 (D1).
 */
export function defaultRegion(): string {
  const sim = simCountryIso();
  return sim && BY_REGION.has(sim) ? sim : INDIA.region;
}

/** Country for a region code, India when unknown or unsupported. */
export function countryFor(region: string | null | undefined): Country {
  return (region && BY_REGION.get(region.toUpperCase())) || INDIA;
}

/**
 * O3 "Suggested" countries (owner decision D1): only the SIM country, else the mobile network's
 * country (`simCountryIso`), when it is known and not India (India is the default). Never the
 * device locale: a phone set to "English (United States)" in India must not suggest the US.
 * Empty when neither is known. Never changes the default country (+91 or the last-used number's
 * country).
 */
export function suggestedCountries(simRegion: string | null | undefined): Country[] {
  const sim = simRegion ? BY_REGION.get(simRegion.toUpperCase()) : undefined;
  return sim && sim.region !== INDIA.region ? [sim] : [];
}

/** Country of defaultRegion(): its calling code is the default for local numbers. */
export function defaultCountry(): Country {
  return countryFor(defaultRegion());
}

/** Regional-indicator flag for a region code ("IN" -> 🇮🇳). Decorative only. */
export function flagOf(region: string): string {
  if (!/^[A-Z]{2}$/i.test(region)) return '';
  return String.fromCodePoint(
    ...[...region.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65),
  );
}

/** Countries matching a search: name, region ("uk" also finds GB) or calling code ("+44"). */
export function searchCountries(query: string): Country[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...COUNTRIES];
  const digits = q.replace(/^\+/, '');
  const alias = q === 'uk' ? 'gb' : q;
  return COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.region.toLowerCase() === alias ||
      (/^\d+$/.test(digits) && c.callingCode.startsWith(digits)),
  );
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Digits in an Indian mobile number without the country code or the trunk "0" (F-1b). */
export const INDIA_NATIONAL_DIGITS = 10;

/**
 * National digits capped to the country's length: India keeps at most 10 digits, after dropping a
 * leading trunk "0" ("098765 43210") or a pasted "91" country code without "+"
 * ("91 98765 43210"). Other countries are left as typed.
 */
export function capNational(digits: string, country: Country): string {
  if (country.region !== INDIA.region) return digits;
  let d = digitsOnly(digits).replace(/^0/, '');
  if (d.length === INDIA_NATIONAL_DIGITS + 2 && d.startsWith(INDIA.callingCode)) d = d.slice(2);
  return d.slice(0, INDIA_NATIONAL_DIGITS);
}

/** Formats national digits as the user types ("9876543210" -> "098765 43210" style per region). */
export function formatNational(digits: string, region: string): string {
  if (!digits) return '';
  return new AsYouType(region as CountryCode).input(digits);
}

export type PhoneEvaluation = {
  /** E.164 when the number is valid for the country (validated by @karyavali/shared). */
  e164: string | null;
  /** Why it is not valid, for the on-blur error. null when valid or empty. */
  problem: 'short' | 'long' | 'invalid' | null;
};

/** Validates national input for a country. Validity always comes from @karyavali/shared. */
export function evaluatePhone(input: string, country: Country): PhoneEvaluation {
  const digits = digitsOnly(input);
  if (!digits) return { e164: null, problem: null };
  let length: string | undefined;
  try {
    length = validatePhoneNumberLength(digits, country.region as CountryCode);
  } catch {
    length = 'INVALID_COUNTRY';
  }
  const e164 = normalizePhone(digits, country.callingCode);
  // India: the shared rules are strict. Elsewhere the shared check is a shape check only, so the
  // number must also have a possible length for its country.
  const lengthOk = country.callingCode === '91' || length === undefined;
  if (e164 && lengthOk && e164.startsWith(`+${country.callingCode}`)) {
    return { e164, problem: null };
  }
  if (length === 'TOO_SHORT' || length === 'NOT_A_NUMBER') return { e164: null, problem: 'short' };
  if (length === 'TOO_LONG') return { e164: null, problem: 'long' };
  if (country.callingCode === '91') {
    return { e164: null, problem: digits.replace(/^0/, '').length < 10 ? 'short' : 'long' };
  }
  return { e164: null, problem: 'invalid' };
}

/**
 * Input that starts with "+" (pasted international number) switches the country:
 * "+44 7700 900123" -> { country: GB, national: "7700900123" }. null when not international.
 */
export function detectInternational(input: string): { country: Country; national: string } | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('+') && !trimmed.startsWith('00')) return null;
  const candidate = trimmed.startsWith('00') ? `+${trimmed.slice(2)}` : trimmed;
  const parsed = parsePhoneNumberFromString(candidate);
  if (!parsed) return null;
  const country = parsed.country
    ? BY_REGION.get(parsed.country)
    : mainCountryForCode(String(parsed.countryCallingCode));
  if (!country) return null;
  return { country, national: String(parsed.nationalNumber) };
}

/** Main region of calling codes shared by several regions. */
const MAIN_REGION: Record<string, string> = {
  '1': 'US',
  '7': 'RU',
  '44': 'GB',
  '47': 'NO',
  '61': 'AU',
  '39': 'IT',
  '212': 'MA',
  '262': 'RE',
  '358': 'FI',
  '590': 'GP',
  '599': 'CW',
};

/** Country for a calling code when the number alone does not say which region it is. */
export function mainCountryForCode(callingCode: string): Country | undefined {
  const main = MAIN_REGION[callingCode];
  if (main) return BY_REGION.get(main);
  return COUNTRIES.find((c) => c.callingCode === callingCode);
}

/** Human display of an E.164 number ("+91 98765 43210"). Falls back to the raw value. */
export function formatInternational(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}

/** National part of an E.164 number for a country, for prefilling the phone field. */
export function nationalOf(e164: string, country: Country): string {
  const prefix = `+${country.callingCode}`;
  return e164.startsWith(prefix) ? e164.slice(prefix.length) : digitsOnly(e164);
}
