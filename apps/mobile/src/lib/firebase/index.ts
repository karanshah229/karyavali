/**
 * React Native Firebase (modular API) for Android and iOS. App code imports Firebase through
 * this module only, so it can be swapped or mocked in one place.
 *
 * Native config comes from firebase-config/<env>/google-services.json and
 * GoogleService-Info.plist, picked by APP_ENV in app.config.ts.
 *
 * Instances are created lazily on first use: importing this file does not touch native code,
 * which keeps unit tests and screens that never use Firebase free of native modules.
 */
import { getApp, type ReactNativeFirebase } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { getDatabase } from '@react-native-firebase/database';
import {
  clearPersistence,
  initializeFirestore,
  terminate,
  type Firestore,
} from '@react-native-firebase/firestore';
import { getFunctions } from '@react-native-firebase/functions';
import { getMessaging } from '@react-native-firebase/messaging';
import { getStorage } from '@react-native-firebase/storage';

import { FUNCTIONS_REGION } from '@/lib/env';

function lazy<T>(create: () => T): (() => T) & { reset(): void } {
  let instance: T | undefined;
  const get = () => (instance ??= create());
  return Object.assign(get, {
    reset: () => {
      instance = undefined;
    },
  });
}

export const firebaseApp = lazy((): ReactNativeFirebase.FirebaseApp => getApp());

export const auth = lazy(() => getAuth(firebaseApp()));

/**
 * Firestore with offline persistence on (the native SDK default, set explicitly so it is
 * visible and cannot be flipped by accident). Offline-first is a product rule (ux-spec §4).
 */
export const db = lazy((): Firestore =>
  initializeFirestore(firebaseApp(), { persistence: true, ignoreUndefinedProperties: true }),
);

/**
 * Removes this account's cached Firestore data from the phone (sign out: "Your tasks will be
 * removed from this phone"). The next `db()` call starts a fresh instance.
 */
export async function clearLocalFirestore(): Promise<void> {
  const instance = db();
  await terminate(instance);
  await clearPersistence(instance);
  db.reset();
}

export const functions = lazy(() => getFunctions(firebaseApp(), FUNCTIONS_REGION));

/** Cloud Storage: avatars/{pid}/… in M0. */
export const storage = lazy(() => getStorage(firebaseApp()));

/** Realtime Database: presence only (architecture/stack.md). */
export const database = lazy(() => getDatabase(firebaseApp()));

export const messaging = lazy(() => getMessaging(firebaseApp()));
