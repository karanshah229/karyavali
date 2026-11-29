/**
 * PNG read/write (pngjs) and image comparison (pixelmatch when installed, otherwise the same
 * YIQ colour-distance rule built in, without anti-aliasing detection).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let PNG;
try {
  ({ PNG } = require('pngjs'));
} catch {
  throw new Error('pngjs is not installed in apps/mobile (npm i -D pngjs pixelmatch).');
}
let pixelmatch = null;
try {
  const mod = await import('pixelmatch');
  pixelmatch = mod.default ?? mod;
} catch {
  pixelmatch = null;
}
export const comparator = pixelmatch
  ? 'pixelmatch'
  : 'built-in YIQ (install pixelmatch for AA detection)';

export const readPng = (file) => PNG.sync.read(readFileSync(file));
export const decodePng = (buf) => PNG.sync.read(buf);
export function writePng(file, { width, height, data }) {
  const png = new PNG({ width, height });
  if (data.copy) data.copy(png.data);
  else png.data.set(data);
  writeFileSync(file, PNG.sync.write(png));
}

/** Paint rectangles {x,y,w,h} (px) a flat colour so they never count as differences. */
export function maskRects(img, rects, rgba = [255, 0, 255, 255]) {
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(img.width, Math.ceil(r.x + r.w));
    const y1 = Math.min(img.height, Math.ceil(r.y + r.h));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * img.width + x) * 4;
        img.data[i] = rgba[0];
        img.data[i + 1] = rgba[1];
        img.data[i + 2] = rgba[2];
        img.data[i + 3] = rgba[3];
      }
  }
}

function blend(c, a) {
  return 255 + (c - 255) * a;
}
function yiqDelta(a, b, i) {
  const aA = a[i + 3] / 255;
  const aB = b[i + 3] / 255;
  const r1 = blend(a[i], aA),
    g1 = blend(a[i + 1], aA),
    b1 = blend(a[i + 2], aA);
  const r2 = blend(b[i], aB),
    g2 = blend(b[i + 1], aB),
    b2 = blend(b[i + 2], aB);
  const y = (r1 - r2) * 0.29889531 + (g1 - g2) * 0.58662247 + (b1 - b2) * 0.11448223;
  const iq = (r1 - r2) * 0.59597799 - (g1 - g2) * 0.2741761 - (b1 - b2) * 0.32180189;
  const q = (r1 - r2) * 0.21147017 - (g1 - g2) * 0.52261711 + (b1 - b2) * 0.31114694;
  return 0.5053 * y * y + 0.299 * iq * iq + 0.1957 * q * q;
}

/**
 * Compare two decoded images (already masked). Returns { diffPixels, total, ratio, diff }.
 * threshold: 0..1 per-pixel colour tolerance (pixelmatch semantics).
 */
export function compareImages(a, b, { threshold = 0.1 } = {}) {
  const { width, height } = a;
  const total = width * height;
  const diff = new PNG({ width, height });
  let diffPixels;
  if (pixelmatch) {
    diffPixels = pixelmatch(a.data, b.data, diff.data, width, height, { threshold, alpha: 0.2 });
  } else {
    const max = 35215 * threshold * threshold;
    diffPixels = 0;
    for (let i = 0; i < total * 4; i += 4) {
      const d = yiqDelta(a.data, b.data, i);
      if (d > max) {
        diffPixels++;
        diff.data.set([255, 0, 0, 255], i);
      } else {
        const g = 255 + (a.data[i] * 0.3 + a.data[i + 1] * 0.59 + a.data[i + 2] * 0.11 - 255) * 0.2;
        diff.data.set([g, g, g, 255], i);
      }
    }
  }
  return { diffPixels, total, ratio: diffPixels / total, diff };
}

/** WCAG relative luminance of an sRGB pixel. */
export function luminance(r, g, b) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export const contrastRatio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

/**
 * Estimated text contrast inside a rectangle: background = most common colour, foreground =
 * the colour most different from it that covers at least ~2% of the pixels. Heuristic.
 */
export function estimateContrast(img, r) {
  const counts = new Map();
  const x0 = Math.max(0, r.x),
    y0 = Math.max(0, r.y);
  const x1 = Math.min(img.width, r.x + r.w),
    y1 = Math.min(img.height, r.y + r.h);
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      // Quantise to 4 bits per channel to merge anti-aliasing noise.
      const key =
        ((img.data[i] >> 4) << 8) | ((img.data[i + 1] >> 4) << 4) | (img.data[i + 2] >> 4);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      n++;
    }
  if (n < 50) return null;
  const toRgb = (k) => [((k >> 8) & 15) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17];
  const sorted = [...counts.entries()].sort((p, q) => q[1] - p[1]);
  const bg = toRgb(sorted[0][0]);
  const lb = luminance(...bg);
  let best = null;
  for (const [k, c] of sorted) {
    if (c < n * 0.02) break;
    const fg = toRgb(k);
    const ratio = contrastRatio(lb, luminance(...fg));
    if (!best || ratio > best.ratio) best = { ratio, fg, bg };
  }
  return best;
}
