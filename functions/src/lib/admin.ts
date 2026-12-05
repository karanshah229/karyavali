import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

let app: App | undefined;

export function adminApp(): App {
  app ??= getApps()[0] ?? initializeApp();
  return app;
}

/** Lazily initialised Firestore (keeps cold starts and unit tests cheap). */
export function db(): Firestore {
  return getFirestore(adminApp());
}

/** Cloud Storage (default bucket of the project). */
export function storage(): Storage {
  return getStorage(adminApp());
}

export function auth(): Auth {
  return getAuth(adminApp());
}
