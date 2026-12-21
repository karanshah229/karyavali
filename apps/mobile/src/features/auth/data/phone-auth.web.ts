import {
  PhoneAuthProvider,
  RecaptchaVerifier,
  signInWithCredential,
  signInWithPhoneNumber,
} from 'firebase/auth';

import { getLocale } from '@/i18n';
import { APP_ENV } from '@/lib/env';
import { auth } from '@/lib/firebase/index.web';

import type { StartOptions } from './phone-auth';

export type { StartOptions };

/** Test phone numbers configured on karyavali-dev. */
const DEV_TEST_NUMBER = /^\+91900000000[1-5]$/;

/** True only in dev builds and only for the configured test numbers. */
export function isDevTestNumber(e164: string): boolean {
  return APP_ENV === 'dev' && DEV_TEST_NUMBER.test(e164);
}

/**
 * Sends the code and resolves with the verification id (web). Firebase needs a reCAPTCHA check in
 * browsers; it is invisible and only shows a challenge when the request looks suspicious. Each
 * request gets a fresh verifier in its own element, because a used widget cannot be reused.
 */
export async function startPhoneVerification(
  e164: string,
  _options: StartOptions = {},
): Promise<string> {
  auth().settings.appVerificationDisabledForTesting = isDevTestNumber(e164);
  // The SMS goes out in the app language (KD-32), read now so a language picked just before applies.
  auth().languageCode = getLocale();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const verifier = new RecaptchaVerifier(auth(), host, { size: 'invisible' });
  try {
    const confirmation = await signInWithPhoneNumber(auth(), e164, verifier);
    return confirmation.verificationId;
  } finally {
    verifier.clear();
    host.remove();
  }
}

/** Signs in with the code. onAuthStateChanged then drives the session (session-controller). */
export async function confirmCode(verificationId: string, code: string): Promise<void> {
  await signInWithCredential(auth(), PhoneAuthProvider.credential(verificationId, code));
}
