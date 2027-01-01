import * as fs from 'node:fs';
import * as path from 'node:path';

import { compressPhoto, pictureKind, previewThumb, stripGifFile } from './compress-photo';
import * as engine from './engine';
import { printMarks } from './print-marks';

import type { Format, Raster } from './engine';

const mockMarked = new Set<object>();
jest.mock('./print-marks', () => ({
  printMarks: jest.fn(async ({ width, height }) => {
    const r = { width, height };
    mockLive.add(r);
    mockMarked.add(r);
    return r;
  }),
}));

/** Pictures by name: what the file holds, and how large each saved version turns out. */
const mockFiles = new Map<string, Uint8Array>();
const mockLive = new Set<object>();
let mockSource = { width: 4032, height: 3024 };
let mockAlpha = false;
let mockWeight: (r: Raster, f: Format) => number = () => 100_000;

jest.mock('./engine', () => {
  let n = 0;
  const raster = (width: number, height: number) => {
    const r = { width, height };
    mockLive.add(r);
    return r;
  };
  return {
    loadRaster: jest.fn(async (_uri: string, edge: number) => {
      const f = Math.min(1, edge / Math.max(mockSource.width, mockSource.height));
      return raster(Math.round(mockSource.width * f), Math.round(mockSource.height * f));
    }),
    changeRaster: jest.fn(async (from, { crop, turns = 0, size }) => {
      const s = size ?? crop ?? from;
      return turns % 2 === 1 && !size ? raster(s.height, s.width) : raster(s.width, s.height);
    }),
    writeRaster: jest.fn(async (r, format) => {
      const uri = `made-${(n += 1)}.${format.type}`;
      mockFiles.set(uri, new Uint8Array());
      return { uri, width: r.width, height: r.height, bytes: mockWeight(r, format) };
    }),
    rasterHasAlpha: jest.fn(async () => mockAlpha),
    releaseRaster: jest.fn((r) => mockLive.delete(r)),
    sizeOf: jest.fn(async (uri) => mockFiles.get(uri)!.length),
    readAll: jest.fn(async (uri) => mockFiles.get(uri)),
    readHead: jest.fn(async (uri, length) => mockFiles.get(uri)!.slice(0, length)),
    writeBytes: jest.fn(async (bytes) => {
      const uri = `kept-${(n += 1)}`;
      mockFiles.set(uri, bytes);
      return uri;
    }),
    discard: jest.fn((uri) => mockFiles.delete(uri)),
  };
});

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(
    parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p)),
  );
/** A JPEG of that size in pixels, `weight` bytes long, with a comment to strip. */
const jpegFile = (width: number, height: number, weight = 1000) =>
  bytes(
    [0xff, 0xd8, 0xff, 0xfe, 0, 8],
    'secret',
    [0xff, 0xc0, 0, 9, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0],
    [0xff, 0xda, 0, 2],
    new Array<number>(weight).fill(7),
    [0xff, 0xd9],
  );
const pngFile = (width: number, height: number, weight = 1000) =>
  bytes(
    [0x89],
    'PNG\r\n\x1a\n',
    [0, 0, 0, 13],
    'IHDR',
    [0, 0, width >> 8, width & 255, 0, 0, height >> 8, height & 255, 8, 6, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, weight >> 8, weight & 255],
    'IDAT',
    new Array<number>(weight + 4).fill(7),
    [0, 0, 0, 0],
    'IEND',
    [0, 0, 0, 0],
  );
const put = (file: Uint8Array, width: number, height: number) => {
  mockFiles.set('in', file);
  mockSource = { width, height };
};
const qualities = () =>
  jest
    .mocked(engine.writeRaster)
    .mock.calls.map(([, f]) => (f.type === 'jpeg' ? f.quality : f.type));

beforeEach(() => {
  jest.clearAllMocks();
  mockFiles.clear();
  mockLive.clear();
  mockAlpha = false;
  mockWeight = () => 100_000;
});
afterEach(() => {
  // Every picture is freed, and only the photo and its thumbnail are left behind.
  expect(mockLive.size).toBe(0);
});

it('reads a large photo at the size it will have, and saves it once', async () => {
  put(jpegFile(4032, 3024, 5000), 4032, 3024);
  const made = await compressPhoto({ uri: 'in', size: 8_000_000 });
  expect(made).toMatchObject({ mime: 'image/jpeg', width: 1600, height: 1200, bytes: 100_000 });
  expect(engine.loadRaster).toHaveBeenCalledWith('in', 1600);
  expect(qualities()).toEqual([0.75, 0.6]);
  expect(engine.rasterHasAlpha).not.toHaveBeenCalled();
  expect(engine.readAll).not.toHaveBeenCalled();
});

it('lowers the quality in steps above 400 KB and deletes what it does not use', async () => {
  put(jpegFile(4032, 3024), 4032, 3024);
  mockWeight = (_r, f) => (f.type === 'jpeg' ? f.quality * 1_000_000 : 0);
  const made = await compressPhoto({ uri: 'in' });
  expect(qualities()).toEqual([0.75, 0.65, 0.55, 0.6]);
  expect(made.bytes).toBe(550_000);
  expect([...mockFiles.keys()].sort()).toEqual(['in', made.uri, made.thumbUri].sort());
});

it('keeps a small JPEG that fits as it is, without its hidden data', async () => {
  put(jpegFile(800, 600), 800, 600);
  const made = await compressPhoto({ uri: 'in' });
  expect(made).toMatchObject({ mime: 'image/jpeg', width: 800, height: 600 });
  expect(Buffer.from(mockFiles.get(made.uri)!).includes('secret')).toBe(false);
  expect(made.bytes).toBe(mockFiles.get(made.uri)!.length);
  expect(qualities()).toEqual([0.6]);
});

it('takes the smaller of the new file and the original, for a larger JPEG that fits', async () => {
  put(jpegFile(1600, 1200, 300_000), 1600, 1200);
  expect((await compressPhoto({ uri: 'in' })).bytes).toBe(100_000);
  mockWeight = () => 350_000;
  expect((await compressPhoto({ uri: 'in' })).bytes).toBeLessThan(300_100);
});

it('saves a photo that has to be turned again, however small', async () => {
  const file = fs.readFileSync(
    path.join(__dirname, '../../../../maestro/fixtures/located-photo.jpg'),
  );
  put(new Uint8Array(file), 1800, 2400);
  const made = await compressPhoto({ uri: 'in' });
  expect(made).toMatchObject({ width: 1200, height: 1600 });
  expect(made.uri).toMatch(/^made-/);
  expect(engine.writeBytes).not.toHaveBeenCalled();
});

it('makes a JPEG of a screenshot, unless its PNG is smaller', async () => {
  put(pngFile(720, 1600, 60_000), 720, 1600);
  mockWeight = () => 50_000;
  expect((await compressPhoto({ uri: 'in' })).mime).toBe('image/jpeg');
  mockWeight = () => 70_000;
  const made = await compressPhoto({ uri: 'in' });
  expect(made.mime).toBe('image/png');
  expect(made.uri).toMatch(/^kept-/);
});

it('keeps see-through pictures PNG, with fewer pixels while over 400 KB', async () => {
  put(pngFile(3000, 3000), 3000, 3000);
  mockAlpha = true;
  mockWeight = (r) => r.width * 400;
  const made = await compressPhoto({ uri: 'in' });
  expect(made).toMatchObject({ mime: 'image/png', width: 1024, bytes: 409_600 });
  expect([...mockFiles.keys()].sort()).toEqual(['in', made.uri, made.thumbUri].sort());
});

it('reads more of a photo that is cropped, and never uploads its original', async () => {
  put(jpegFile(1000, 800), 1000, 800);
  const edit = { crop: { x: 0.5, y: 0, w: 0.5, h: 0.5 }, turns: 1 as const };
  const made = await compressPhoto({ uri: 'in' }, edit);
  expect(engine.loadRaster).toHaveBeenCalledWith('in', 4096);
  expect(engine.changeRaster).toHaveBeenCalledWith(expect.anything(), {
    crop: { originX: 500, originY: 0, width: 500, height: 400 },
    turns: 1,
    size: undefined,
  });
  expect(made).toMatchObject({ width: 400, height: 500 });
  expect(engine.readAll).not.toHaveBeenCalled();
});

const marks = [{ id: 1, kind: 'hide' as const, rect: { x: 0, y: 0, w: 0.5, h: 0.5 } }];

it('makes the file and the thumbnail from the picture with its marks', async () => {
  // So small that without marks the original would be kept.
  put(jpegFile(1000, 800), 1000, 800);
  const edit = { crop: { x: 0, y: 0, w: 1, h: 1 }, turns: 0 as const, marks };
  const made = await compressPhoto({ uri: 'in' }, edit);
  expect(engine.readAll).not.toHaveBeenCalled();
  expect(made.uri).toMatch(/^made-/);
  expect(printMarks).toHaveBeenCalledWith({ width: 1000, height: 800 }, edit, false);
  const [[main], [small]] = jest.mocked(engine.changeRaster).mock.calls.length
    ? [
        jest.mocked(engine.writeRaster).mock.calls[0]!,
        jest.mocked(engine.changeRaster).mock.calls[0]!,
      ]
    : [[null], [null]];
  expect(mockMarked.has(main as object)).toBe(true);
  expect(mockMarked.has(small as object)).toBe(true);
});

it('draws marks on the small picture, never on the original', async () => {
  put(jpegFile(4032, 3024), 4032, 3024);
  await compressPhoto({ uri: 'in' }, { crop: { x: 0, y: 0, w: 1, h: 1 }, turns: 1, marks });
  expect(jest.mocked(printMarks).mock.calls[0]![0]).toMatchObject({ width: 1200, height: 1600 });
});

it('saves nothing when the marks can not be drawn', async () => {
  put(jpegFile(4032, 3024), 4032, 3024);
  jest.mocked(printMarks).mockRejectedValueOnce(new Error('the photo is missing'));
  const edit = { crop: { x: 0, y: 0, w: 1, h: 1 }, turns: 0 as const, marks };
  await expect(compressPhoto({ uri: 'in' }, edit)).rejects.toThrow('missing');
  expect(engine.writeRaster).not.toHaveBeenCalled();
});

it('frees the picture when it can not be saved', async () => {
  put(jpegFile(4032, 3024), 4032, 3024);
  jest.mocked(engine.writeRaster).mockRejectedValueOnce(new Error('disk full'));
  await expect(compressPhoto({ uri: 'in' })).rejects.toThrow('disk full');
});

it('keeps a GIF moving, and refuses one it can not read', async () => {
  const gif = bytes('GIF89a', [40, 0, 30, 0, 0, 0, 0], [0x21, 0xfe, 4], 'note', [0], [0x2c, 0, 0]);
  const whole = Uint8Array.from([...gif, 0, 0, 40, 0, 30, 0, 0, 2, 1, 1, 0, 0x3b]);
  put(whole, 40, 30);
  const made = await stripGifFile({ uri: 'in' });
  expect(made).toMatchObject({ mime: 'image/gif', width: 40, height: 30 });
  expect(Buffer.from(mockFiles.get(made.uri)!).includes('note')).toBe(false);
  put(gif.slice(0, 13), 40, 30);
  await expect(stripGifFile({ uri: 'in' })).rejects.toThrow();
});

it('tells pictures from other files, and the shape of a photo', async () => {
  mockFiles.set('pdf', bytes('%PDF-1.7 xxxxxxxxxxxx'));
  put(jpegFile(4032, 3024), 4032, 3024);
  expect(await pictureKind('pdf')).toBeNull();
  expect(await pictureKind('in')).toBe('jpeg');
  expect(await previewThumb('in')).toMatchObject({ width: 256, height: 192 });
});
