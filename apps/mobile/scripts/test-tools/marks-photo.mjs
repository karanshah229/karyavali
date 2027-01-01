/**
 * A 12-megapixel test photo for marks (KD-87 slice 3), and a check of the file the app made of it.
 * Used by scripts/marks-photo.mjs and the hybrid `kd87-draw-12mp`. Both run in a browser without a
 * window, which has the JPEG reader and writer.
 *
 * The photo: text in ten sizes, fine lines, camera-like noise, and in the middle a bar in a pink
 * that is nowhere else. "Hide" added by its button covers that bar.
 */
import { Buffer } from 'node:buffer';

import { launch } from './web.mjs';

const WIDTH = 4032;
const HEIGHT = 3024;

async function inBrowser(fn, arg) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(fn, arg);
  } finally {
    await browser.close();
  }
}

/** The JPEG as a Buffer. */
export async function makePhoto() {
  const base64 = await inBrowser(
    async ([width, height]) => {
      const c = Object.assign(document.createElement('canvas'), { width, height });
      const g = c.getContext('2d');
      const sky = g.createLinearGradient(0, 0, width, height);
      sky.addColorStop(0, '#d9d2c0');
      sky.addColorStop(1, '#8fa39a');
      g.fillStyle = sky;
      g.fillRect(0, 0, width, height);
      g.fillStyle = '#1a1a1a';
      let y = 100;
      for (let size = 36; size <= 108; size += 8) {
        g.font = `${size}px sans-serif`;
        g.fillText(
          `${size} px  Parcel 2 of 3, 12 Sample Street, 0123456789`,
          160,
          (y += size * 1.3),
        );
      }
      for (let x = 160; x < width - 160; x += 16) g.fillRect(x, 2100, x % 48 === 16 ? 8 : 4, 700);
      // Noise, the same each time.
      const image = g.getImageData(0, 0, width, height);
      let seed = 87;
      for (let i = 0; i < image.data.length; i += 4) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const n = (seed / 2147483648 - 0.5) * 24;
        for (let k = 0; k < 3; k += 1) image.data[i + k] += n;
      }
      g.putImageData(image, 0, 0);
      // Inside the block of "Add block": 40% of the width, 12% of the height, in the middle.
      g.fillStyle = '#ff00ff';
      g.fillRect(width * 0.32, height * 0.46, width * 0.36, height * 0.08);
      return c.toDataURL('image/jpeg', 0.95).split(',')[1];
    },
    [WIDTH, HEIGHT],
  );
  return Buffer.from(base64, 'base64');
}

/**
 * Compares the file the app saved with the same photo made smaller by the browser.
 * `sharpness`: detail in the text and lines, 1 is as much as the browser keeps.
 */
export async function checkPhoto(original, saved) {
  const found = await inBrowser(
    async ([from, to]) => {
      const open = async (base64) =>
        createImageBitmap(await (await fetch(`data:image/jpeg;base64,${base64}`)).blob());
      const pixels = (bitmap, width, height) => {
        const c = Object.assign(document.createElement('canvas'), { width, height });
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(bitmap, 0, 0, width, height);
        return g.getImageData(0, 0, width, height).data;
      };
      const made = await open(to);
      const { width, height } = made;
      const a = pixels(await open(from), width, height);
      const b = pixels(made, width, height);
      const at = (x, y) => (y * width + x) * 4;
      let pink = 0;
      for (let i = 0; i < b.length; i += 4)
        if (b[i] - b[i + 1] > 60 && b[i + 2] - b[i + 1] > 60) pink += 1;
      let lightest = 0;
      for (let y = Math.ceil(height * 0.46); y < height * 0.54; y += 1)
        for (let x = Math.ceil(width * 0.32); x < width * 0.68; x += 1)
          lightest = Math.max(lightest, b[at(x, y)], b[at(x, y) + 1], b[at(x, y) + 2]);
      const detail = (data) => {
        let sum = 0;
        for (const [top, bottom] of [
          [0.03, 0.4],
          [0.7, 0.92],
        ])
          for (let y = Math.ceil(height * top); y < height * bottom; y += 1)
            for (let x = Math.ceil(width * 0.05); x < width * 0.95; x += 1)
              sum += Math.abs(data[at(x, y) + 1] - data[at(x + 1, y) + 1]);
        return sum;
      };
      return { width, height, pink, lightest, sharpness: detail(b) / detail(a) };
    },
    [original.toString('base64'), saved.toString('base64')],
  );
  const problems = [];
  if (Math.max(found.width, found.height) !== 1600) problems.push('the long side is not 1600 px');
  if (found.pink > 0) problems.push(`${found.pink} pixels still show what "Hide" covers`);
  if (found.lightest > 6) problems.push(`the block is not black (${found.lightest})`);
  if (found.sharpness < 0.8) problems.push('less sharp than it should be');
  return { ...found, kilobytes: Math.round(saved.length / 1024), problems };
}
