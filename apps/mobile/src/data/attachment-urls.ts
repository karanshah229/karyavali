import * as React from 'react';

/**
 * Download URLs of attachment files and thumbnails (Firebase Storage). Cached per path for the
 * session. Firebase is loaded on first use (dynamic import), so cards and comment rows that only
 * render with this hook stay free of native modules in unit tests.
 *
 * A path that is not readable yet (its uploader is still offline) reports `missing` and is tried
 * again a few times with backoff.
 */
const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export type StorageUrlFetcher = (path: string) => Promise<string>;

let fetcher: StorageUrlFetcher = async (path) => {
  const [{ getDownloadURL, ref }, { storage }] = await Promise.all([
    import('@react-native-firebase/storage'),
    import('@/lib/firebase'),
  ]);
  return getDownloadURL(ref(storage(), path));
};

/** Tests swap the fetcher. */
export function setStorageUrlFetcher(next: StorageUrlFetcher): void {
  fetcher = next;
  cache.clear();
  inflight.clear();
}

/** URL of a Storage object (cached). */
export function storageUrl(path: string): Promise<string> {
  const hit = cache.get(path);
  if (hit) return Promise.resolve(hit);
  let p = inflight.get(path);
  if (!p) {
    p = fetcher(path).then(
      (url) => {
        cache.set(path, url);
        inflight.delete(path);
        return url;
      },
      (error: unknown) => {
        inflight.delete(path);
        throw error;
      },
    );
    inflight.set(path, p);
  }
  return p;
}

export function cachedStorageUrl(path: string | null | undefined): string | null {
  return path ? (cache.get(path) ?? null) : null;
}

const RETRY_MS = [2000, 5000, 15000, 30000];

/**
 * `{ url, missing }` for a Storage path. `localUri` (a file still in the outbox on this phone)
 * wins, so the uploader sees the photo at once, offline too.
 */
export function useStorageUrl(
  path: string | null | undefined,
  localUri?: string | null,
): { url: string | null; missing: boolean } {
  const [state, setState] = React.useState<{
    path: string | null;
    url: string | null;
    missing: boolean;
  }>(() => ({ path: path ?? null, url: cachedStorageUrl(path), missing: false }));
  React.useEffect(() => {
    if (!path || localUri) return;
    if (cache.has(path)) return;
    let alive = true;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      storageUrl(path).then(
        (url) => alive && setState({ path, url, missing: false }),
        () => {
          if (!alive) return;
          setState({ path, url: null, missing: true });
          const delay = RETRY_MS[attempt];
          attempt += 1;
          if (delay !== undefined) timer = setTimeout(run, delay);
        },
      );
    };
    run();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [path, localUri]);
  if (localUri) return { url: localUri, missing: false };
  if (!path) return { url: null, missing: false };
  const hit = cache.get(path);
  if (hit) return { url: hit, missing: false };
  return state.path === path
    ? { url: state.url, missing: state.missing }
    : { url: null, missing: false };
}
