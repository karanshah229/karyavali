/**
 * Files waiting to upload, kept in the browser's database so they survive a closed tab. The key is
 * the `blob:` URL the app uses for the file; those URLs die with the tab, the stored file does not.
 */
const DB = 'karyavali-files';
const STORE = 'files';

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

/** Stores the file behind `uri` and returns the `blob:` URL to use for it. */
export async function keepFile(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const url = uri.startsWith('blob:') ? uri : URL.createObjectURL(blob);
  // Without room in the database the upload still works, it just does not survive the tab.
  await run('readwrite', (s) => s.put(blob, url)).catch(() => undefined);
  return url;
}

export async function dropFile(url: string): Promise<void> {
  URL.revokeObjectURL(url);
  await run('readwrite', (s) => s.delete(url)).catch(() => undefined);
}

/** A working URL for a stored file: the same one while its tab lives, else a new one. */
export async function restoreFile(url: string): Promise<string | null> {
  try {
    await fetch(url);
    return url;
  } catch {
    const blob = await run<Blob | undefined>('readonly', (s) => s.get(url)).catch(() => undefined);
    if (!blob) return null;
    const next = URL.createObjectURL(blob);
    await run('readwrite', (s) => s.put(blob, next)).catch(() => undefined);
    await run('readwrite', (s) => s.delete(url)).catch(() => undefined);
    return next;
  }
}
