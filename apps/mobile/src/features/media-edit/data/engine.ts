import { File, FileMode, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';

import { webpHasAlpha } from '../domain/image-bytes';

import type { Size } from '../domain/compression';
import type { Turns } from '../domain/edits';

/**
 * Pictures on the phone (KD-87): read at the size that is needed, crop, turn, resize, write.
 * Everything runs outside the JavaScript thread, and a picture is upright once read (the camera's
 * "turn me" flag is followed). Written files hold pixels only: no camera data, no location.
 * engine.web.ts does the same in browsers.
 */
export type Raster = Size & { image: ImageRef };
export type Change = {
  crop?: { originX: number; originY: number; width: number; height: number };
  turns?: Turns;
  size?: Size;
};
export type Format = { type: 'jpeg'; quality: number } | { type: 'png' };
export type Written = Size & { uri: string; bytes: number };

const raster = (image: ImageRef): Raster => ({ width: image.width, height: image.height, image });

async function render(context: ReturnType<typeof ImageManipulator.manipulate>): Promise<Raster> {
  try {
    return raster(await context.renderAsync());
  } finally {
    context.release();
  }
}

/** Reads a picture, at most `maxEdge` long: 50 megapixels never have to fit in memory. */
export function loadRaster(uri: string, maxEdge: number): Promise<Raster> {
  return render(ImageManipulator.manipulate(uri, { maxWidth: maxEdge, maxHeight: maxEdge }));
}

export function changeRaster(from: Raster, { crop, turns, size }: Change): Promise<Raster> {
  const context = ImageManipulator.manipulate(from.image);
  if (crop) context.crop(crop);
  if (turns) context.rotate(turns * 90);
  if (size) {
    const across = crop ?? from;
    let width = turns && turns % 2 === 1 ? across.height : across.width;
    // In halves: one big step skips pixels, and thin lines and small text break.
    while (width > size.width * 2) {
      width = Math.round(width / 2);
      context.resize({ width, height: Math.round((width * size.height) / size.width) });
    }
    context.resize(size);
  }
  return render(context);
}

export async function writeRaster(from: Raster, format: Format): Promise<Written> {
  const saved = await from.image.saveAsync(
    format.type === 'png'
      ? { format: SaveFormat.PNG }
      : { format: SaveFormat.JPEG, compress: format.quality },
  );
  return {
    uri: saved.uri,
    width: saved.width,
    height: saved.height,
    bytes: new File(saved.uri).size,
  };
}

/** Any see-through part? The WebP encoder looks at every pixel and says so in the file. */
export async function rasterHasAlpha(from: Raster): Promise<boolean> {
  const probe = await from.image.saveAsync({ format: SaveFormat.WEBP, compress: 0 });
  try {
    return webpHasAlpha(await readHead(probe.uri, 32));
  } finally {
    discard(probe.uri);
  }
}

export function releaseRaster(from: Raster): void {
  from.image.release();
}

export async function sizeOf(uri: string): Promise<number> {
  return new File(uri).size;
}

export function readAll(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

/** The first bytes of a file. */
export async function readHead(uri: string, length: number): Promise<Uint8Array> {
  const file = new File(uri);
  const handle = file.open(FileMode.ReadOnly);
  try {
    return await handle.readBytes(Math.min(length, file.size));
  } finally {
    handle.close();
  }
}

let seq = 0;
export async function writeBytes(bytes: Uint8Array, _mime: string): Promise<string> {
  seq += 1;
  const file = new File(Paths.cache, `media-${Date.now()}-${seq}`);
  await file.write(bytes);
  return file.uri;
}

/** Deletes a working copy; anything outside the app's cache is left alone. */
export function discard(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone.
  }
}
