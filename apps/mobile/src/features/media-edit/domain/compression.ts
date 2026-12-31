import { IMAGE_JPEG_QUALITY, IMAGE_MAX_EDGE, THUMB_MAX_EDGE } from '@karyavali/shared';

/**
 * How small pictures are made before the upload (RFC KD-87, "Making everything smaller before the
 * upload"): 1600 px like WhatsApp, and a budget in KB that lowers the quality step by step like
 * Signal. Pure sums; `data/compress-photo.ts` does the work.
 */
export type Size = { width: number; height: number };

const KB = 1024;
/** Very wide or tall pictures (long screenshots) keep this much on the short side, to stay readable… */
const MIN_SHORT_EDGE = 720;
/** …up to this length. Also the largest picture ever held in memory (browsers on iPhones: 16.7 MP). */
export const MAX_LONG_EDGE = 4096;
/** Tried in turn until the picture is within its budget; the last one is taken as it is. */
export const JPEG_QUALITIES = [IMAGE_JPEG_QUALITY, 0.65, 0.55] as const;
const BUDGET_BYTES = 400 * KB;
/** The pixels that budget is for (1600 × 1200). Longer pictures get more in proportion. */
const BUDGET_PIXELS = IMAGE_MAX_EDGE * IMAGE_MAX_EDGE * 0.75;
/** A JPEG at most this large that fits already is not saved again: each time costs quality. */
export const SMALL_JPEG_BYTES = 256 * KB;
/** Above this the original never wins against the new file: don't read it. */
export const READ_ORIGINAL_BYTES = 1536 * KB;
export const THUMB_QUALITY = 0.6;
export const PNG_MIN_EDGE = 1024;
const PNG_STEP = 0.8;

function scaled({ width, height }: Size, factor: number): Size {
  if (factor >= 1) return { width, height };
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

function bounded(size: Size, long: number, short: number, longest: number): Size {
  const l = Math.max(size.width, size.height);
  const s = Math.min(size.width, size.height);
  if (l <= 0 || s <= 0) return size;
  return scaled(size, Math.min(1, longest / l, Math.max(long / l, short / s)));
}

/** The size a picture is uploaded in. Never larger than it is. */
export const uploadSize = (size: Size): Size =>
  bounded(size, IMAGE_MAX_EDGE, MIN_SHORT_EDGE, MAX_LONG_EDGE);

/** The small picture for the grid and cards, cropped there to a square. */
export const thumbSize = (size: Size): Size =>
  bounded(size, THUMB_MAX_EDGE, THUMB_MAX_EDGE / 2, THUMB_MAX_EDGE * 2);

/** The next smaller size to try for a see-through picture that is over its budget, or null. */
export function smallerPng(size: Size): Size | null {
  const long = Math.max(size.width, size.height);
  if (long <= PNG_MIN_EDGE) return null;
  return scaled(size, Math.max(PNG_STEP, PNG_MIN_EDGE / long));
}

export const budgetFor = ({ width, height }: Size): number =>
  BUDGET_BYTES * Math.max(1, (width * height) / BUDGET_PIXELS);

export const sameSize = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;
