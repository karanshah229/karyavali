/**
 * Web counterpart of ./index.ts: the same lazily created instances on the Firebase JS SDK. On web,
 * metro.config.js also maps every `@react-native-firebase/*` import to the JS SDK (or to a thin
 * adapter in ./web), so the data layer is shared unchanged (.ai/engineering/web.md).
 */
import Constants from 'expo-constants';
import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import {
  clearIndexedDbPersistence,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';

import { FIREBASE_PROJECT_ID, FUNCTIONS_REGION } from '@/lib/env';

function lazy<T>(create: () => T): (() => T) & { reset(): void } {
  let instance: T | undefined;
  const get = () => (instance ??= create());
  return Object.assign(get, {
    reset: () => {
      instance = undefined;
    },
  });
}

/** Public web config from firebase-config/<env>/web.json (app.config.ts `extra.firebaseWeb`). */
export const firebaseApp = lazy((): FirebaseApp => {
  if (getApps().length > 0) return getApp();
  const options = Constants.expoConfig?.extra?.firebaseWeb as FirebaseOptions | undefined;
  if (!options?.apiKey)
    throw new Error('Missing firebase-config/<env>/web.json (see .ai/engineering/web.md)');
  return initializeApp(options);
});

export const auth = lazy(() => getAuth(firebaseApp()));

/** Firestore with the offline cache on, shared by every open tab. */
export const db = lazy((): Firestore =>
  initializeFirestore(firebaseApp(), {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  }),
);

/** Set while a sign-out is still removing the cache, so closing the page cannot leave it behind. */
const CLEARING = 'karyavali.clearing-cache';

/** Finishes an interrupted clean-up. Queued before Firestore opens the database, so it goes first. */
if (typeof localStorage !== 'undefined' && localStorage.getItem(CLEARING)) {
  const request = indexedDB.deleteDatabase(`firestore/[DEFAULT]/${FIREBASE_PROJECT_ID}/main`);
  request.onsuccess = () => localStorage.removeItem(CLEARING);
}

/** Removes this account's cached Firestore data from the browser (sign out). */
export async function clearLocalFirestore(): Promise<void> {
  localStorage.setItem(CLEARING, '1');
  const instance = db();
  await terminate(instance);
  db.reset();
  await clearIndexedDbPersistence(instance);
  localStorage.removeItem(CLEARING);
}

export const functions = lazy(() => getFunctions(firebaseApp(), FUNCTIONS_REGION));
export const storage = lazy(() => getStorage(firebaseApp()));
export const database = lazy(() => getDatabase(firebaseApp()));
