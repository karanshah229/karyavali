import { auth } from '@/lib/firebase';

/** Where Firebase Auth keeps the signed-in user in the browser (@firebase/auth indexed_db.ts). */
const DB_NAME = 'firebaseLocalStorageDb';
const STORE = 'firebaseLocalStorage';

/** How long the browser gets to open its storage; then the Welcome page comes after all. */
const LIMIT_MS = 20_000;
/** Page loads in a row that may start again, so a broken storage cannot keep a page reloading. */
const MAX_RETRIES = 2;
const RETRIES = 'karyavali.sign-in-retries';

/**
 * KD-95: Firebase waits twice 2.5 seconds for the browser's storage and then reports
 * "signed out", so on a busy computer a signed-in person got the Welcome page. Before believing it
 * at launch, look for the saved user without that limit: if there is one, load the page again (the
 * storage is open by then), otherwise call `signedOut`.
 */
export function confirmSignedOut(signedOut: () => void): void {
  void hasSavedUser().then((saved) => {
    const retries = Number(sessionStorage.getItem(RETRIES) ?? 0);
    if (saved && retries < MAX_RETRIES) {
      sessionStorage.setItem(RETRIES, String(retries + 1));
      location.reload();
      return;
    }
    sessionStorage.removeItem(RETRIES);
    signedOut();
  });
}

function hasSavedUser(): Promise<boolean> {
  const { config, name } = auth();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), LIMIT_MS);
    const answer = (saved: boolean) => {
      clearTimeout(timer);
      resolve(saved);
    };
    try {
      const open = indexedDB.open(DB_NAME);
      // Nobody signed in here before: leave creating it to Firebase.
      open.onupgradeneeded = () => open.transaction?.abort();
      open.onerror = () => answer(false);
      open.onsuccess = () => {
        const db = open.result;
        const done = (saved: boolean) => {
          db.close();
          answer(saved);
        };
        if (!db.objectStoreNames.contains(STORE)) return done(false);
        const get = db
          .transaction(STORE, 'readonly')
          .objectStore(STORE)
          .get(`firebase:authUser:${config.apiKey}:${name}`);
        get.onsuccess = () => done(!!(get.result as { value?: unknown } | undefined)?.value);
        get.onerror = () => done(false);
      };
    } catch {
      answer(false);
    }
  });
}
