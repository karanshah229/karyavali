import {
  PhoneAuthProvider,
  signInWithCredential,
  signInWithPhoneNumber,
  verifyPhoneNumber,
} from '@react-native-firebase/auth';
import { Platform } from 'react-native';

import { APP_ENV } from '@/lib/env';
import { auth } from '@/lib/firebase';

import { RESEND_AFTER_S } from '../stores/onboarding';

/** Test phone numbers configured on karyavali-dev (+91 90000 00001..05, code 123456). */
const DEV_TEST_NUMBER = /^\+91900000000[1-5]$/;

/** True only in dev builds and only for the configured test numbers. */
export function isDevTestNumber(e164: string): boolean {
  return APP_ENV === 'dev' && DEV_TEST_NUMBER.test(e164);
}

export type StartOptions = {
  forceResend?: boolean;
  /** Android: the provider read the SMS (or verified instantly). */
  onAutoVerified?: (verificationId: string, code: string | null) => void;
};

/**
 * Sends the code and resolves with the verification id.
 *
 * Android uses verifyPhoneNumber so Google Play services can read the SMS (SMS Retriever) and so
 * a resend can be forced. iOS uses signInWithPhoneNumber (the OS suggests the code above the
 * keyboard). Either way the code is confirmed with {@link confirmCode}, which only needs the id,
 * so a killed app can resume.
 */
export function startPhoneVerification(e164: string, options: StartOptions = {}): Promise<string> {
  // Dev builds only: the karyavali-dev test numbers skip app verification (reCAPTCHA / Play
  // Integrity), so they work on emulators. Real numbers keep normal verification.
  auth().settings.appVerificationDisabledForTesting = isDevTestNumber(e164);
  if (Platform.OS !== 'android') {
    return signInWithPhoneNumber(auth(), e164).then((confirmation) => {
      const id = confirmation.verificationId;
      if (!id) throw Object.assign(new Error('No verification id'), { code: 'auth/unknown' });
      return id;
    });
  }
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    verifyPhoneNumber(auth(), e164, RESEND_AFTER_S, options.forceResend ?? false).on(
      'state_changed',
      (snapshot) => {
        if (snapshot.state === 'sent') {
          settled = true;
          resolve(snapshot.verificationId);
        } else if (snapshot.state === 'verified') {
          if (!settled) {
            settled = true;
            resolve(snapshot.verificationId);
          }
          options.onAutoVerified?.(snapshot.verificationId, snapshot.code);
        } else if (snapshot.state === 'error' && !settled) {
          settled = true;
          reject(snapshot.error ?? new Error('Verification failed'));
        }
        // 'timeout': auto-retrieval stopped; the user types the code.
      },
    );
  });
}

/** Signs in with the code. onAuthStateChanged then drives the session (session-controller). */
export async function confirmCode(verificationId: string, code: string): Promise<void> {
  const credential = PhoneAuthProvider.credential(verificationId, code);
  await signInWithCredential(auth(), credential);
}
