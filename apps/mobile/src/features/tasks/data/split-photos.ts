import { isImageMime, isVideoMime } from '@karyavali/shared';

import { pictureKind } from '@/features/media-edit';

import { mimeOf, type PickedFile } from '../domain/attachments';

/** Which files open in the photo preview. A photo without a type or ending is known by its bytes. */
export async function splitPhotos(
  files: readonly PickedFile[],
): Promise<{ photos: PickedFile[]; others: PickedFile[] }> {
  const photos: PickedFile[] = [];
  const others: PickedFile[] = [];
  for (const file of files) {
    const mime = mimeOf(file);
    const photo =
      file.kind !== 'folder' &&
      !isVideoMime(mime) &&
      (isImageMime(mime) || (await pictureKind(file.uri).catch(() => null)) !== null);
    (photo ? photos : others).push(file);
  }
  return { photos, others };
}
