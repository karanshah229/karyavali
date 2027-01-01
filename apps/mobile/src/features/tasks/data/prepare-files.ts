import { isImageMime } from '@karyavali/shared';

import type { PreparedFile } from '@/data/attachments';
import {
  compressPhoto,
  discardCopy,
  fileSize,
  pictureKind,
  stripGifFile,
  type Edit,
} from '@/features/media-edit';

import {
  finalCheck,
  mimeOf,
  nameFor,
  nameOf,
  precheck,
  type PickedFile,
  type Rejection,
} from '../domain/attachments';

/** A chosen file, with what was done to it in the preview, if anything (KD-87). */
export type PreparePart = PickedFile & { edit?: Edit };
export type PrepareOutcome = { files: PreparedFile[]; rejected: Rejection[] };
/** Puts a working copy where it waits for its upload; resolves with its new place. */
type Keep = (uri: string, name: string) => Promise<string>;

/** Every picture is made smaller and loses its camera data and location (features/media-edit). */
async function preparePicture(file: PreparePart, gif: boolean, name: string, keep: Keep) {
  const made = gif ? await stripGifFile(file) : await compressPhoto(file, file.edit);
  const named = nameFor(name, made.mime);
  const { width, height, mime, bytes: size } = made;
  const rejection = finalCheck({ name: named, mime, size });
  if (rejection) {
    discardCopy(made.uri);
    discardCopy(made.thumbUri);
    return rejection;
  }
  const uri = await keep(made.uri, named);
  const thumbUri = await keep(made.thumbUri, `thumb-${named.replace(/\.[a-z]+$/i, '')}.jpg`);
  // The picker's copy still has the location in it.
  discardCopy(file.uri);
  return { name: named, mime, size, uri, thumbUri, width, height };
}

async function prepareDocument(file: PreparePart, mime: string, name: string, keep: Keep) {
  const size = file.size ?? (await fileSize(file.uri));
  const rejection = finalCheck({ name, mime, size });
  if (rejection) return rejection;
  const uri = await keep(file.uri, name);
  return {
    ...{ name, mime, size, uri, thumbUri: null, width: null, height: null },
    ...(file.durationMs ? { durationMs: file.durationMs } : {}),
  };
}

/**
 * Makes chosen files ready for the upload, one after the other so that ten large photos are never
 * in memory together. Refuses videos and files over 10 MB (pictures: after they were made smaller).
 * A picture that can't be prepared is refused, never uploaded as it is.
 */
export async function prepareWith(
  keep: Keep,
  picked: readonly PreparePart[],
  onFile?: (file: PreparedFile) => void,
): Promise<PrepareOutcome> {
  const files: PreparedFile[] = [];
  const rejected: Rejection[] = [];
  for (const [i, file] of picked.entries()) {
    const early = precheck(file, i);
    if (early) {
      rejected.push(early);
      continue;
    }
    const mime = mimeOf(file);
    const name = nameOf(file, mime, i);
    let result: PreparedFile | Rejection;
    try {
      // Names and types can be wrong: a photo without either must not go out with its location.
      const kind = await pictureKind(file.uri);
      result =
        kind || isImageMime(mime)
          ? await preparePicture(file, kind === 'gif' && !file.edit, name, keep)
          : await prepareDocument(file, mime, name, keep);
    } catch {
      result = { name, reason: 'failed' };
    }
    if ('reason' in result) {
      rejected.push(result);
      continue;
    }
    files.push(result);
    onFile?.(result);
  }
  return { files, rejected };
}
