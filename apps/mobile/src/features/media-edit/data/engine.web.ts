import { fetchBlob } from '@/lib/web/download';

import type { Change, Format, Written } from './engine';
import type { Size } from '../domain/compression';

export type { Change, Format, Written };

/**
 * Pictures in browsers (KD-87), with the browser's own image reader and canvas: they turn a photo
 * upright, resize it smoothly and off the main thread where they can. Written files hold pixels
 * only: no camera data, no location. Same functions as engine.ts.
 */
export type Raster = Size & { canvas: HTMLCanvasElement };

export function canvasOf({ width, height }: Size) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  // Browsers on small phones run out of canvas memory.
  if (!context) throw new Error('no canvas');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

export async function loadRaster(uri: string, maxEdge: number): Promise<Raster> {
  const image = new Image();
  image.src = uri;
  await image.decode();
  const { naturalWidth, naturalHeight } = image;
  const factor = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
  const size = {
    width: Math.max(1, Math.round(naturalWidth * factor)),
    height: Math.max(1, Math.round(naturalHeight * factor)),
  };
  const { canvas, context } = canvasOf(size);
  context.drawImage(image, 0, 0, size.width, size.height);
  image.src = '';
  return { ...size, canvas };
}

export async function changeRaster(
  from: Raster,
  { crop, turns = 0, size }: Change,
): Promise<Raster> {
  const source = crop ?? { originX: 0, originY: 0, width: from.width, height: from.height };
  const sideways = turns % 2 === 1;
  const out = size ?? {
    width: sideways ? source.height : source.width,
    height: sideways ? source.width : source.height,
  };
  const { canvas, context } = canvasOf(out);
  context.translate(out.width / 2, out.height / 2);
  context.rotate((turns * Math.PI) / 2);
  const width = sideways ? out.height : out.width;
  const height = sideways ? out.width : out.height;
  context.drawImage(
    from.canvas,
    source.originX,
    source.originY,
    source.width,
    source.height,
    -width / 2,
    -height / 2,
    width,
    height,
  );
  return { ...out, canvas };
}

export async function writeRaster(from: Raster, format: Format): Promise<Written> {
  const blob = await new Promise<Blob | null>((resolve) =>
    from.canvas.toBlob(
      resolve,
      `image/${format.type}`,
      format.type === 'jpeg' ? format.quality : undefined,
    ),
  );
  if (!blob || blob.size === 0) throw new Error('not written');
  return {
    uri: URL.createObjectURL(blob),
    width: from.width,
    height: from.height,
    bytes: blob.size,
  };
}

export async function rasterHasAlpha(from: Raster): Promise<boolean> {
  const context = from.canvas.getContext('2d');
  if (!context) return true;
  // In strips: a whole long screenshot at once would be 60 MB.
  const rows = 256;
  for (let top = 0; top < from.height; top += rows) {
    const height = Math.min(rows, from.height - top);
    const { data } = context.getImageData(0, top, from.width, height);
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
  }
  return false;
}

/** Frees the pixels now; browsers may otherwise keep them for a long time. */
export function releaseRaster(from: Raster): void {
  from.canvas.width = 0;
  from.canvas.height = 0;
}

export async function sizeOf(uri: string): Promise<number> {
  return (await fetchBlob(uri)).size;
}

export async function readAll(uri: string): Promise<Uint8Array> {
  return new Uint8Array(await (await fetchBlob(uri)).arrayBuffer());
}

export async function readHead(uri: string, length: number): Promise<Uint8Array> {
  return new Uint8Array(await (await fetchBlob(uri)).slice(0, length).arrayBuffer());
}

export async function writeBytes(bytes: Uint8Array, mime: string): Promise<string> {
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
}

export function discard(uri: string): void {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}
