import { File, Paths } from 'expo-file-system';

import {
  changeRaster,
  discard,
  loadRaster,
  rasterHasAlpha,
  releaseRaster,
  writeRaster,
  type Raster,
} from './engine';
import { requestPrint, type Tile } from './print-queue';
import { marksOf, type Edit } from '../domain/edits';
import { placeOf } from '../domain/place';
import { shapesOf } from '../domain/shapes';

/**
 * Draws the marks of `edit` into `picture`, which is already cropped, turned and in the size it is
 * uploaded in (KD-87 slice 3). Returns a new picture of the same size, with the pixels under "Hide"
 * replaced; `picture` stays the caller's to free. Rejects rather than returning a picture without
 * the photo or without the marks. This is the only step that differs between ways of saving:
 * another library would replace this file and nothing else.
 *
 * On the phone react-native-svg draws photo and marks (`MarkPrinter`) and hands the result over as
 * a PNG in base64. Two things to know about it, both read in its source (15.16.0):
 * - It leaves the photo out, without an error, when Android has dropped it from memory. So the
 *   result is checked.
 * - It draws on the main thread and the PNG of a photo takes a few MB. So this only ever gets the
 *   small picture, at most about 3 megapixels, never the original.
 */
export async function printMarks(
  picture: Raster,
  edit: Edit,
  /** The photo itself has see-through parts. */
  seeThrough: boolean,
): Promise<Raster> {
  const { width, height } = picture;
  const shapes = shapesOf(marksOf(edit), placeOf(edit, picture));
  const files: string[] = [];
  try {
    const tiles = await cutUp(picture, seeThrough, files);
    const started = Date.now();
    const base64 = await requestPrint({ width, height, tiles, shapes });
    // Sizes and time only, also in release builds (logcat), for hybrid `kd87-draw-12mp`.
    console.log(
      `[karyavali] marks ${width}x${height}: ${Date.now() - started} ms, PNG ${Math.round((base64.length * 0.75) / 1024)} KB`,
    );
    // Without the photo the same marks give the same PNG.
    if (seeThrough && base64 === (await requestPrint({ width, height, tiles: [], shapes })))
      throw new Error('the photo is missing');
    const file = new File(Paths.cache, `marks-${Date.now()}-${(seq += 1)}.png`);
    files.push(file.uri);
    await file.write(base64, { encoding: 'base64' });
    const printed = await loadRaster(file.uri, Math.max(width, height));
    try {
      if (printed.width !== width || printed.height !== height) throw new Error('another size');
      if (!seeThrough) await checkPhoto(printed, tiles);
      return printed;
    } catch (error) {
      releaseRaster(printed);
      throw error;
    }
  } finally {
    files.forEach(discard);
  }
}

let seq = 0;
/** Android's image cache halves pictures longer than 2048 px; parts of this length stay sharp. */
const TILE = 2000;
const QUALITY = 0.95;

async function cutUp(picture: Raster, seeThrough: boolean, files: string[]): Promise<Tile[]> {
  const tiles: Tile[] = [];
  for (let y = 0; y < picture.height; y += TILE)
    for (let x = 0; x < picture.width; x += TILE) {
      const width = Math.min(TILE, picture.width - x);
      const height = Math.min(TILE, picture.height - y);
      const whole = width === picture.width && height === picture.height;
      const part = whole
        ? picture
        : await changeRaster(picture, { crop: { originX: x, originY: y, width, height } });
      try {
        const { uri } = await writeRaster(
          part,
          seeThrough ? { type: 'png' } : { type: 'jpeg', quality: QUALITY },
        );
        files.push(uri);
        tiles.push({ uri, x, y, width, height });
      } finally {
        if (!whole) releaseRaster(part);
      }
    }
  return tiles;
}

/** Where a part of the photo is missing the picture is see-through. Its very edge doesn't count. */
async function checkPhoto(printed: Raster, tiles: readonly Tile[]): Promise<void> {
  for (const { x, y, width, height } of tiles) {
    const [dx, dy] = [width > 8 ? 2 : 0, height > 8 ? 2 : 0];
    const inner = await changeRaster(printed, {
      crop: {
        originX: x + dx,
        originY: y + dy,
        width: width - 2 * dx,
        height: height - 2 * dy,
      },
    });
    try {
      if (await rasterHasAlpha(inner)) throw new Error('the photo is missing');
    } finally {
      releaseRaster(inner);
    }
  }
}
