import { ImageManipulator } from 'expo-image-manipulator';

import { changeRaster, discard, loadRaster, rasterHasAlpha, type Raster } from './engine';

const mockDeleted: string[] = [];
let mockHead = new Uint8Array();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: { manipulate: jest.fn() },
}));
jest.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 'r' },
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn((uri: string) => ({
    uri,
    size: 100,
    open: () => ({ readBytes: async () => mockHead, close: jest.fn() }),
    delete: () => mockDeleted.push(uri),
  })),
}));

const image = { width: 1600, height: 1200, release: jest.fn(), saveAsync: jest.fn() };
const context = {
  crop: jest.fn(),
  rotate: jest.fn(),
  resize: jest.fn(),
  release: jest.fn(),
  renderAsync: jest.fn(async () => image),
};
const from = { width: 4000, height: 3000, image } as unknown as Raster;

beforeEach(() => {
  jest.clearAllMocks();
  mockDeleted.length = 0;
  jest.mocked(ImageManipulator.manipulate).mockReturnValue(context as never);
});

it('never reads more pixels than needed', async () => {
  await loadRaster('file:///a.jpg', 1600);
  expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///a.jpg', {
    maxWidth: 1600,
    maxHeight: 1600,
  });
  expect(context.release).toHaveBeenCalledTimes(1);
});

it('crops, turns, then makes it smaller in halves', async () => {
  const crop = { originX: 0, originY: 0, width: 4000, height: 2000 };
  await changeRaster(from, { crop, turns: 1, size: { width: 400, height: 800 } });
  expect(context.crop).toHaveBeenCalledWith(crop);
  expect(context.rotate).toHaveBeenCalledWith(90);
  expect(context.resize.mock.calls.map(([s]) => s)).toEqual([
    { width: 1000, height: 2000 },
    { width: 500, height: 1000 },
    { width: 400, height: 800 },
  ]);
});

it('frees the work when it fails', async () => {
  context.renderAsync.mockRejectedValueOnce(new Error('out of memory'));
  await expect(changeRaster(from, { turns: 2 })).rejects.toThrow();
  expect(context.release).toHaveBeenCalledTimes(1);
});

it('asks the WebP encoder about see-through parts and deletes the try', async () => {
  image.saveAsync.mockResolvedValue({ uri: 'file:///cache/probe.webp' });
  mockHead = new Uint8Array(Buffer.from('RIFFxxxxWEBPVP8 xxxxx'));
  expect(await rasterHasAlpha(from)).toBe(false);
  expect(mockDeleted).toEqual(['file:///cache/probe.webp']);
});

it('deletes only its own working copies', () => {
  discard('file:///storage/DCIM/photo.jpg');
  expect(mockDeleted).toEqual([]);
});
