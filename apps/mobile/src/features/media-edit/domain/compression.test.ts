import { budgetFor, smallerPng, thumbSize, uploadSize } from './compression';

const size = (width: number, height: number) => ({ width, height });

it('makes photos 1600 px long and never larger than they are', () => {
  expect(uploadSize(size(4032, 3024))).toEqual(size(1600, 1200));
  expect(uploadSize(size(3024, 4032))).toEqual(size(1200, 1600));
  expect(uploadSize(size(8160, 6120))).toEqual(size(1600, 1200));
  expect(uploadSize(size(1920, 1080))).toEqual(size(1600, 900));
  expect(uploadSize(size(800, 600))).toEqual(size(800, 600));
  expect(uploadSize(size(1080, 2400))).toEqual(size(720, 1600));
});

it('keeps long screenshots and panoramas readable, up to 4096 px', () => {
  expect(uploadSize(size(1080, 5400))).toEqual(size(720, 3600));
  expect(uploadSize(size(1080, 8000))).toEqual(size(553, 4096));
  expect(uploadSize(size(12000, 3000))).toEqual(size(2880, 720));
  expect(uploadSize(size(300, 9000))).toEqual(size(137, 4096));
  expect(uploadSize(size(20000, 1))).toEqual(size(4096, 1));
});

it('leaves a picture that already has its size alone', () => {
  for (const s of [size(4032, 3024), size(1080, 5400), size(1080, 8000), size(12000, 3000)])
    expect(uploadSize(uploadSize(s))).toEqual(uploadSize(s));
});

it('makes thumbnails 512 px long, longer ones for very long pictures', () => {
  expect(thumbSize(size(1600, 1200))).toEqual(size(512, 384));
  expect(thumbSize(size(720, 3600))).toEqual(size(205, 1024));
  expect(thumbSize(size(100, 80))).toEqual(size(100, 80));
});

it('allows 400 KB, and more for more pixels', () => {
  expect(budgetFor(size(1600, 1200))).toBe(400 * 1024);
  expect(budgetFor(size(800, 600))).toBe(400 * 1024);
  expect(budgetFor(size(720, 3600))).toBeCloseTo(400 * 1024 * 1.35);
});

it('makes see-through pictures smaller in steps, down to 1024 px', () => {
  expect(smallerPng(size(1600, 1200))).toEqual(size(1280, 960));
  expect(smallerPng(size(1280, 960))).toEqual(size(1024, 768));
  expect(smallerPng(size(1024, 768))).toBeNull();
});
