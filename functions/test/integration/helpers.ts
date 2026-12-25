/**
 * Helpers for integration tests. They run against the emulators started by
 * `firebase emulators:exec --config ../firebase.test.json` (auth, firestore,
 * functions), which sets the *_EMULATOR_HOST env vars. Fallbacks are the same
 * test ports, so a stray run only ever talks to local emulators.
 */
process.env.GCLOUD_PROJECT ??= 'demo-karyavali';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:28080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:29099';
process.env.FIREBASE_EMULATOR_HUB ??= '127.0.0.1:24400';

import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { expect } from 'vitest';
import { TEST_PHONE_HMAC_SECRET } from '../../src/config';
import { phoneKey } from '../../src/lib/phoneKey';

export const PROJECT_ID = 'demo-karyavali';
export const REGION = 'asia-south1';
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;
const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;

const app =
  getApps()[0] ??
  initializeApp({
    projectId: PROJECT_ID,
    // For tests that run server code here, not in the emulator.
    storageBucket: `${PROJECT_ID}.appspot.com`,
  });
export const db: Firestore = getFirestore(app);

export const testPhoneKey = (e164: string): string => phoneKey(e164, TEST_PHONE_HMAC_SECRET);

let functionsBase: Promise<string> | null = null;
function functionsUrl(): Promise<string> {
  functionsBase ??= (async () => {
    const res = await fetch(`http://${process.env.FIREBASE_EMULATOR_HUB}/emulators`);
    const info = (await res.json()) as { functions?: { host: string; port: number } };
    if (!info.functions) throw new Error("The Functions emulator isn't running");
    return `http://${info.functions.host}:${info.functions.port}/${PROJECT_ID}/${REGION}`;
  })();
  return functionsBase;
}

export async function clearFirestore(): Promise<void> {
  // 409: triggers of the test before this one are still writing. Try again until they are done.
  for (let tries = 0; ; tries++) {
    const r = await fetch(
      `${FIRESTORE}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    if (r.ok) return;
    if (r.status !== 409 || tries >= 60) throw new Error(`Clearing Firestore failed: ${r.status}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export async function clearAuth(): Promise<void> {
  const r = await fetch(`${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  });
  if (!r.ok) throw new Error(`Clearing Auth failed: ${r.status}`);
}

export async function waitFor<T>(
  fn: () => Promise<T | null | undefined | false>,
  what: string,
  timeoutMs = 60_000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

export interface TestUser {
  uid: string;
  pid: string;
  phone: string;
  idToken: string;
  call<T = unknown>(name: string, data?: unknown): Promise<T>;
}

function decodeClaims(idToken: string): Record<string, unknown> {
  const payload = idToken.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function authPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(`Auth ${path} failed: ${json.error?.message ?? res.status}`);
  return json;
}

/**
 * Phone sign-up exactly as a device does it (send code, read it from the
 * emulator, verify), so the beforeUserCreated blocking function runs.
 */
export async function signUp(phone: string): Promise<TestUser> {
  const { sessionInfo } = await authPost<{ sessionInfo: string }>('accounts:sendVerificationCode', {
    phoneNumber: phone,
    recaptchaToken: 'emulator',
  });
  const codes = (await (
    await fetch(`${AUTH}/emulator/v1/projects/${PROJECT_ID}/verificationCodes`)
  ).json()) as {
    verificationCodes: { sessionInfo: string; code: string }[];
  };
  const code = codes.verificationCodes.find((c) => c.sessionInfo === sessionInfo)?.code;
  if (!code) throw new Error('No verification code in the emulator');
  const res = await authPost<{ idToken: string; localId: string }>(
    'accounts:signInWithPhoneNumber',
    { sessionInfo, code },
  );
  const pid = decodeClaims(res.idToken).pid;
  if (typeof pid !== 'string') throw new Error('ID token has no pid claim');
  return {
    uid: res.localId,
    pid,
    phone,
    idToken: res.idToken,
    call: (name, data) => callFunction(name, data, res.idToken),
  };
}

export class CallError extends Error {
  constructor(
    readonly status: string,
    message: string,
  ) {
    super(message);
  }
}

/** Call an onCall function over the callable protocol. */
export async function callFunction<T>(
  name: string,
  data: unknown = {},
  idToken?: string,
): Promise<T> {
  const res = await fetch(`${await functionsUrl()}/${name}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ data }),
  });
  const json = (await res.json()) as { result?: T; error?: { status: string; message: string } };
  if (json.error) throw new CallError(json.error.status, json.error.message);
  return json.result as T;
}

/** Expect a callable to fail with the given canonical status (e.g. INVALID_ARGUMENT). */
export async function expectStatus(p: Promise<unknown>, status: string): Promise<void> {
  try {
    await p;
  } catch (err) {
    expect((err as CallError).status).toBe(status);
    return;
  }
  throw new Error(`Expected ${status} but the call succeeded`);
}

// Random base per run, then a counter: unique, always 10 national digits starting with 9.
let seq = Math.floor(Math.random() * 500_000_000);
/** A unique Indian mobile number for this run. */
export function nextPhone(): string {
  seq = (seq + 1) % 1_000_000_000;
  return `+919${String(seq).padStart(9, '0')}`;
}

export async function cleanup(): Promise<void> {
  await Promise.all(getApps().map((a) => deleteApp(a)));
}
