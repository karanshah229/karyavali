import type { Received } from '@/lib/web/file-drops';

import { pastedFileName } from '../domain/notes-paste';

import type { PickedFile } from '../domain/attachments';

/** Size in pixels, upright; only the start of the file is read for it. */
function sizeOfPicture(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    // Size unknown: the picture is still made smaller, only not as precisely.
    image.onerror = () => resolve(null);
    image.src = uri;
  });
}

/** Browsers: pasted or dropped files (KD-8, KD-87) as a picker would hand them over. */
export async function toPickedFiles({ files, folders, by }: Received): Promise<PickedFile[]> {
  const at = new Date();
  const picked = await Promise.all(
    files.map(async (file, i): Promise<PickedFile> => {
      const uri = URL.createObjectURL(file);
      const size = file.type.startsWith('image/') ? await sizeOfPicture(uri) : null;
      return {
        uri,
        name: by === 'paste' ? pastedFileName(file.name, file.type, at, i) : file.name,
        mime: file.type || null,
        size: file.size,
        width: size?.width ?? null,
        height: size?.height ?? null,
      };
    }),
  );
  const refused = folders.map((name): PickedFile => ({
    uri: '',
    name,
    mime: null,
    size: null,
    kind: 'folder',
  }));
  return [...picked, ...refused];
}
