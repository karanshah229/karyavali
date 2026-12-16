/**
 * `@react-native-firebase/storage` on web: the JS SDK plus `putFile`, which the JS SDK lacks (it
 * uploads Blobs, not file paths). Covers what the app uses: await, `on('state_changed')`, cancel.
 */
import {
  uploadBytesResumable,
  type StorageReference,
  type UploadMetadata,
  type UploadTask,
} from 'firebase/storage';

export * from 'firebase/storage';

type Progress = { bytesTransferred: number; totalBytes: number };

export type PutFileTask = PromiseLike<void> & {
  on(event: 'state_changed', next: (snapshot: Progress) => void): void;
  cancel(): boolean;
};

/** Uploads a local file. `uri` is a `blob:` or `data:` URL here. */
export function putFile(
  target: StorageReference,
  uri: string,
  metadata?: UploadMetadata,
): PutFileTask {
  const listeners = new Set<(snapshot: Progress) => void>();
  let task: UploadTask | null = null;
  let cancelled = false;
  const canceledError = () =>
    Object.assign(new Error('Upload cancelled'), { code: 'storage/canceled' });
  const done = (async () => {
    const blob = await (await fetch(uri)).blob();
    if (cancelled) throw canceledError();
    task = uploadBytesResumable(target, blob, metadata);
    task.on('state_changed', (snapshot) => listeners.forEach((fn) => fn(snapshot)));
    await task;
  })();
  // A caller that only cancels must not cause an unhandled rejection.
  done.catch(() => undefined);
  return {
    then: (onFulfilled, onRejected) => done.then(onFulfilled, onRejected),
    on: (_event, next) => void listeners.add(next),
    cancel: () => {
      cancelled = true;
      return task ? task.cancel() : true;
    },
  };
}
