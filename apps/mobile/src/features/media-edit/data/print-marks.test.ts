import * as engine from './engine';
import { printMarks } from './print-marks';
import { PRINT_LIMIT_MS, requestPrint, usePrintQueue, type QueuedJob } from './print-queue';

import type { Raster } from './engine';
import type { Edit } from '../domain/edits';

const mockLive = new Set<object>();
const mockFiles = new Set<string>();
let mockAlpha = false;
let mockLoaded: { width: number; height: number } | null = null;

jest.mock('expo-file-system', () => ({
  Paths: { cache: {} },
  File: jest.fn((_dir: unknown, name: string) => ({
    uri: name,
    write: jest.fn(async () => void mockFiles.add(name)),
  })),
}));
jest.mock('./engine', () => {
  const raster = (width: number, height: number) => {
    const r = { width, height };
    mockLive.add(r);
    return r;
  };
  let n = 0;
  return {
    loadRaster: jest.fn(async () => raster(mockLoaded!.width, mockLoaded!.height)),
    changeRaster: jest.fn(async (_from, { crop }) => raster(crop.width, crop.height)),
    writeRaster: jest.fn(async (r, { type }) => {
      const uri = `part-${(n += 1)}.${type}`;
      mockFiles.add(uri);
      return { uri, width: r.width, height: r.height, bytes: 1 };
    }),
    rasterHasAlpha: jest.fn(async () => mockAlpha),
    releaseRaster: jest.fn((r) => mockLive.delete(r)),
    discard: jest.fn((uri) => mockFiles.delete(uri)),
  };
});

const edit: Edit = {
  crop: { x: 0, y: 0, w: 1, h: 1 },
  turns: 0,
  marks: [{ id: 1, kind: 'hide', rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } }],
};
const picture = (width: number, height: number) => {
  mockLoaded = { width, height };
  return { width, height } as Raster;
};
/** Stands in for `MarkPrinter`. */
let jobs: QueuedJob[] = [];
let answer: (job: QueuedJob) => string = () => 'png';
const stop = usePrintQueue.subscribe(({ jobs: [job] }) => {
  if (!job || jobs.includes(job)) return;
  jobs.push(job);
  void Promise.resolve().then(() => job.done(answer(job)));
});
afterAll(stop);

beforeEach(() => {
  jobs = [];
  answer = () => 'png';
  mockAlpha = false;
  mockLive.clear();
  mockFiles.clear();
});
afterEach(() => {
  expect(mockFiles.size).toBe(0);
  expect(usePrintQueue.getState().jobs).toEqual([]);
});

it('draws the photo and its marks at the size it is saved in', async () => {
  const made = await printMarks(picture(1600, 1200), edit, false);
  expect(made).toMatchObject({ width: 1600, height: 1200 });
  expect(jobs).toHaveLength(1);
  expect(jobs[0]).toMatchObject({ width: 1600, height: 1200, tiles: [{ x: 0, width: 1600 }] });
  expect(jobs[0]!.shapes.at(-1)).toMatchObject({ kind: 'block', color: '#000000' });
  expect([...mockLive]).toEqual([made]);
});

it('hands a long picture over in parts, or Android would halve it', async () => {
  await printMarks(picture(720, 4096), edit, false);
  expect(jobs[0]!.tiles.map(({ y, height }) => [y, height])).toEqual([
    [0, 2000],
    [2000, 2000],
    [4000, 96],
  ]);
});

it('refuses a picture from which the photo is missing', async () => {
  mockAlpha = true;
  await expect(printMarks(picture(1600, 1200), edit, false)).rejects.toThrow('missing');
  expect(mockLive.size).toBe(0);
});

it('tells a see-through photo from a missing one by drawing the marks alone', async () => {
  answer = ({ tiles }) => (tiles.length ? 'with photo' : 'without');
  await printMarks(picture(800, 600), edit, true);
  expect(jobs).toHaveLength(2);
  expect(jobs[0]!.tiles[0]!.uri).toMatch(/png$/);
  answer = () => 'the same';
  await expect(printMarks(picture(800, 600), edit, true)).rejects.toThrow('missing');
});

it('refuses a picture of another size, and an empty one', async () => {
  const wrong = picture(1600, 1200);
  mockLoaded = { width: 800, height: 600 };
  await expect(printMarks(wrong, edit, false)).rejects.toThrow('size');
  answer = () => '';
  await expect(printMarks(picture(1600, 1200), edit, false)).rejects.toThrow('not drawn');
});

it('gives up when nothing is drawn', async () => {
  jest.useFakeTimers();
  try {
    answer = () => 'never used';
    const silent = { width: 1, height: 1, tiles: [], shapes: [] };
    // The stand-in only looks at the first job, so a second one waits for ever.
    usePrintQueue.setState({ jobs: [{ ...silent, id: -1, done: () => undefined }] });
    const waiting = expect(requestPrint(silent)).rejects.toThrow('in time');
    jest.advanceTimersByTime(PRINT_LIMIT_MS + 1);
    await waiting;
    expect(engine.loadRaster).toBeDefined();
  } finally {
    usePrintQueue.setState({ jobs: [] });
    jest.useRealTimers();
  }
});
