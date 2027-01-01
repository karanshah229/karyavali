import { changeRaster, loadRaster, releaseRaster, writeRaster } from './engine';

/** Longest side of a profile photo: shown at 96 dp at most, so 400 px stays sharp (KD-87). */
export const AVATAR_SIZE = 400;
const AVATAR_QUALITY = 0.7;

/** A square profile photo ready for the upload, without camera data or location. */
export async function squarePhoto(uri: string): Promise<string> {
  const read = await loadRaster(uri, AVATAR_SIZE * 2);
  try {
    const side = Math.min(AVATAR_SIZE, Math.max(read.width, read.height));
    const small = await changeRaster(read, { size: { width: side, height: side } });
    try {
      return (await writeRaster(small, { type: 'jpeg', quality: AVATAR_QUALITY })).uri;
    } finally {
      releaseRaster(small);
    }
  } finally {
    releaseRaster(read);
  }
}
