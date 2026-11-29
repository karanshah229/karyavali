import { defineSecret } from 'firebase-functions/params';

/** All functions run here (Firestore database must be in the same region). */
export const REGION = 'asia-south1';

/** HMAC key for phoneKey. Created with `firebase functions:secrets:set PHONE_HMAC_SECRET`. */
export const PHONE_HMAC_SECRET = defineSecret('PHONE_HMAC_SECRET');

/**
 * Secret used only by the emulators and tests (demo-karyavali). Never valid in
 * a real project: the deployed code refuses to run without the real secret.
 */
export const TEST_PHONE_HMAC_SECRET = 'karyavali-emulator-test-secret-not-for-production';

/** Max numbers per matchContacts call. Larger address books are sent in pages. */
export const MATCH_CONTACTS_MAX = 500;

export function isEmulator(): boolean {
  return process.env.FUNCTIONS_EMULATOR === 'true';
}

/** The HMAC secret for this runtime. */
export function phoneHmacSecret(): string {
  let value: string;
  try {
    value = PHONE_HMAC_SECRET.value();
  } catch {
    value = '';
  }
  if (value) return value;
  if (isEmulator()) return TEST_PHONE_HMAC_SECRET;
  throw new Error('PHONE_HMAC_SECRET is not configured');
}
