import {
  changeRaster,
  discard,
  loadRaster,
  rasterHasAlpha,
  readAll,
  readHead,
  releaseRaster,
  sizeOf,
  writeBytes,
  writeRaster,
  type Raster,
  type Written,
} from './engine';
import { printMarks } from './print-marks';
import {
  budgetFor,
  JPEG_QUALITIES,
  MAX_LONG_EDGE,
  READ_ORIGINAL_BYTES,
  sameSize,
  SMALL_JPEG_BYTES,
  smallerPng,
  THUMB_QUALITY,
  thumbSize,
  uploadSize,
  type Size,
} from '../domain/compression';
import { cropPixels } from '../domain/crop';
import { marksOf, NO_EDIT, sameEdit, sameRect, WHOLE, type Edit } from '../domain/edits';
import {
  inspectImage,
  sniffImage,
  withoutHiddenData,
  type ImageInfo,
  type ImageKind,
} from '../domain/image-bytes';

/**
 * Makes one picture ready for the upload (KD-87, rules in domain/compression.ts): smaller, turned
 * upright, with its edits, and without camera data or location. The files it returns are working
 * copies: keep them elsewhere, then `discard` them.
 */
export type PhotoSource = {
  uri: string;
  size?: number | null;
  width?: number | null;
  height?: number | null;
};
export type CompressedPhoto = Size & {
  uri: string;
  mime: 'image/jpeg' | 'image/png' | 'image/gif';
  bytes: number;
  thumbUri: string;
};
type Main = Omit<CompressedPhoto, 'thumbUri'>;

/** Enough of a file to find its size in pixels behind the camera's own small preview. */
const HEAD_BYTES = 256 * 1024;

/** What the file really is, whatever its name and type say. Null: not a picture. */
export async function pictureKind(uri: string): Promise<ImageKind | null> {
  return sniffImage(await readHead(uri, 16));
}

/**
 * The upright picture, cropped and turned, in the size it will have; its marks come later. Free it
 * with `releaseRaster`.
 */
async function render(source: PhotoSource, edit: Edit, info: ImageInfo | null): Promise<Raster> {
  const known =
    info?.width && info.height
      ? { width: info.width, height: info.height }
      : source.width && source.height
        ? { width: source.width, height: source.height }
        : null;
  const cropped = !sameRect(edit.crop, WHOLE);
  const target = known ? uploadSize(known) : null;
  // A crop needs more of the original, to stay sharp.
  const edge = target && !cropped ? Math.max(target.width, target.height) : MAX_LONG_EDGE;
  const full = await loadRaster(source.uri, edge);
  const crop = cropped ? cropPixels(edit.crop, full) : undefined;
  const upright = crop ?? full;
  const turned =
    edit.turns % 2 === 1
      ? { width: upright.height, height: upright.width }
      : { width: upright.width, height: upright.height };
  const size = uploadSize(turned);
  if (!crop && edit.turns === 0 && sameSize(size, full)) return full;
  try {
    return await changeRaster(full, {
      crop,
      turns: edit.turns,
      size: sameSize(size, turned) ? undefined : size,
    });
  } finally {
    releaseRaster(full);
  }
}

/** The original without its hidden data, when it may be uploaded as it is. */
async function strippedOriginal(
  source: PhotoSource,
  edit: Edit,
  info: ImageInfo | null,
): Promise<{ bytes: Uint8Array; size: Size } | null> {
  if (!sameEdit(edit, NO_EDIT) || !info || !info.width || !info.height) return null;
  if ((info.kind !== 'jpeg' && info.kind !== 'png') || info.orientation !== 1) return null;
  const size = { width: info.width, height: info.height };
  if (!sameSize(uploadSize(size), size)) return null;
  if ((source.size ?? (await sizeOf(source.uri))) > READ_ORIGINAL_BYTES) return null;
  const bytes = withoutHiddenData(await readAll(source.uri));
  return bytes ? { bytes, size } : null;
}

async function jpeg(picture: Raster): Promise<Written> {
  const budget = budgetFor(picture);
  let best: Written | null = null;
  for (const quality of JPEG_QUALITIES) {
    const next = await writeRaster(picture, { type: 'jpeg', quality });
    if (best) discard(best.uri);
    best = next;
    if (best.bytes <= budget) break;
  }
  return best!;
}

/** See-through pictures stay PNG; only fewer pixels make those smaller. */
async function png(picture: Raster): Promise<Written> {
  let best = await writeRaster(picture, { type: 'png' });
  let size = smallerPng(picture);
  while (size && best.bytes > budgetFor(best)) {
    const less = await changeRaster(picture, { size });
    try {
      const next = await writeRaster(less, { type: 'png' });
      discard(best.uri);
      best = next;
    } finally {
      releaseRaster(less);
    }
    size = smallerPng(size);
  }
  return best;
}

async function thumbnail(picture: Raster): Promise<string> {
  const size = thumbSize(picture);
  const small = sameSize(size, picture) ? picture : await changeRaster(picture, { size });
  try {
    return (await writeRaster(small, { type: 'jpeg', quality: THUMB_QUALITY })).uri;
  } finally {
    if (small !== picture) releaseRaster(small);
  }
}

export async function compressPhoto(
  source: PhotoSource,
  edit: Edit = NO_EDIT,
): Promise<CompressedPhoto> {
  const info = inspectImage(await readHead(source.uri, HEAD_BYTES));
  const original = await strippedOriginal(source, edit, info);
  const keepOriginal = async (): Promise<Main> => {
    const mime = info!.kind === 'png' ? 'image/png' : 'image/jpeg';
    const { bytes, size } = original!;
    return { ...size, uri: await writeBytes(bytes, mime), mime, bytes: bytes.length };
  };
  let picture = await render(source, edit, info);
  try {
    let seeThrough: boolean | null = null;
    const looksThrough = async () =>
      (seeThrough ??= info?.kind !== 'jpeg' && (await rasterHasAlpha(picture)));
    if (marksOf(edit).length > 0) {
      // Everything below, the thumbnail too, is made from the picture with its marks.
      const marked = await printMarks(picture, edit, await looksThrough());
      releaseRaster(picture);
      picture = marked;
    }
    let main: Main;
    if (original && info?.kind === 'jpeg' && original.bytes.length <= SMALL_JPEG_BYTES)
      main = await keepOriginal();
    else {
      const keepPng = await looksThrough();
      const made = keepPng ? await png(picture) : await jpeg(picture);
      if (original && original.bytes.length <= made.bytes) {
        discard(made.uri);
        main = await keepOriginal();
      } else main = { ...made, mime: keepPng ? 'image/png' : 'image/jpeg' };
    }
    return { ...main, thumbUri: await thumbnail(picture) };
  } finally {
    releaseRaster(picture);
  }
}

/** GIFs keep their frames: the same file without its hidden data, with a still thumbnail. */
export async function stripGifFile(source: PhotoSource): Promise<CompressedPhoto> {
  const bytes = withoutHiddenData(await readAll(source.uri));
  if (!bytes) throw new Error('unreadable GIF');
  const info = inspectImage(bytes);
  const still = await loadRaster(source.uri, MAX_LONG_EDGE);
  try {
    return {
      width: info?.width || still.width,
      height: info?.height || still.height,
      uri: await writeBytes(bytes, 'image/gif'),
      mime: 'image/gif',
      bytes: bytes.length,
      thumbUri: await thumbnail(still),
    };
  } finally {
    releaseRaster(still);
  }
}

/** A small picture for the strip, which also tells the shape of the upright photo. */
export async function previewThumb(uri: string): Promise<Written> {
  const small = await loadRaster(uri, 256);
  try {
    return await writeRaster(small, { type: 'jpeg', quality: THUMB_QUALITY });
  } finally {
    releaseRaster(small);
  }
}

/** The photo cropped and turned, as it will look in the task; its marks are drawn over it. */
export async function previewEdit(source: PhotoSource, edit: Edit): Promise<Written> {
  const picture = await render(source, edit, null);
  try {
    return await writeRaster(picture, { type: 'jpeg', quality: JPEG_QUALITIES[0] });
  } finally {
    releaseRaster(picture);
  }
}
