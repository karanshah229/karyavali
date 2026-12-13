import { HttpsError } from 'firebase-functions/v2/https';
import { isLocale, normalizePhone, type Locale } from '@karyavali/shared';
import { MATCH_CONTACTS_MAX } from '../config';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const MAX_PHONE_INPUT = 40;

/** matchContacts input: up to MATCH_CONTACTS_MAX strings. Returns unique inputs. */
export function parseMatchContacts(data: unknown): string[] {
  if (!isRecord(data) || !Array.isArray(data.phones))
    throw new HttpsError('invalid-argument', 'phones must be an array of strings');
  const phones = data.phones;
  if (phones.length > MATCH_CONTACTS_MAX)
    throw new HttpsError('invalid-argument', `At most ${MATCH_CONTACTS_MAX} phones per call`);
  for (const p of phones) {
    if (typeof p !== 'string' || p.length > MAX_PHONE_INPUT)
      throw new HttpsError('invalid-argument', 'phones must be an array of strings');
  }
  return [...new Set(phones as string[])];
}

/** ensureDormantPerson input: one phone, normalised to E.164. */
export function parsePhoneArg(data: unknown): string {
  if (!isRecord(data) || typeof data.phone !== 'string' || data.phone.length > MAX_PHONE_INPUT) {
    throw new HttpsError('invalid-argument', 'phone must be a string');
  }
  const e164 = normalizePhone(data.phone);
  if (!e164) throw new HttpsError('invalid-argument', 'Not a valid phone number');
  return e164;
}

export const THEMES = ['system', 'light', 'dark'] as const;
export const DISPLAY_NAME_MAX = 60;
const URL_MAX = 2048;

export interface ProfileUpdate {
  displayName?: string;
  avatarUrl?: string | null;
  theme?: (typeof THEMES)[number];
  /** D16: one of LOCALES ('en' | 'hi' | 'fr' | 'de'). */
  locale?: Locale;
}

/** updateProfile input. Only the given fields change. */
export function parseProfileUpdate(data: unknown): ProfileUpdate {
  if (!isRecord(data)) throw new HttpsError('invalid-argument', 'Expected an object');
  const allowed = new Set(['displayName', 'avatarUrl', 'theme', 'locale']);
  for (const key of Object.keys(data))
    if (!allowed.has(key)) throw new HttpsError('invalid-argument', `Unknown field: ${key}`);
  const out: ProfileUpdate = {};
  if ('displayName' in data) {
    if (typeof data.displayName !== 'string')
      throw new HttpsError('invalid-argument', 'displayName must be a string');
    const name = data.displayName.replace(/\s+/g, ' ').trim();
    if (!name) throw new HttpsError('invalid-argument', 'Name is required');
    if (name.length > DISPLAY_NAME_MAX)
      throw new HttpsError(
        'invalid-argument',
        `Name must be at most ${DISPLAY_NAME_MAX} characters`,
      );
    out.displayName = name;
  }
  if ('avatarUrl' in data) {
    const url = data.avatarUrl;
    if (url === null) out.avatarUrl = null;
    else if (typeof url === 'string' && url.length <= URL_MAX && /^https:\/\/[^\s]+$/.test(url))
      out.avatarUrl = url;
    else throw new HttpsError('invalid-argument', 'avatarUrl must be an https URL or null');
  }
  if ('theme' in data) {
    const theme = data.theme;
    if (typeof theme !== 'string' || !(THEMES as readonly string[]).includes(theme))
      throw new HttpsError('invalid-argument', 'Unknown theme');
    out.theme = theme as ProfileUpdate['theme'] & string;
  }
  if ('locale' in data) {
    // A supported language, or a tag of one ("hi-IN" is stored as "hi"); others are refused.
    const lang =
      typeof data.locale === 'string' ? data.locale.split(/[-_]/)[0]?.toLowerCase() : null;
    if (!isLocale(lang) || !/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(String(data.locale)))
      throw new HttpsError('invalid-argument', 'Invalid locale');
    out.locale = lang;
  }
  if (Object.keys(out).length === 0) throw new HttpsError('invalid-argument', 'Nothing to update');
  return out;
}
