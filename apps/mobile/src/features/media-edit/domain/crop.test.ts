import {
  cropPixels,
  cutAt,
  dragCorner,
  fitShape,
  fromView,
  grabAt,
  MIN_PART,
  moveRect,
  shapeRatio,
  SIDES,
  stepSide,
  toView,
  turnedAspect,
  turnView,
} from './crop';
import { WHOLE, type Rect, type Turns } from './edits';

const close = (a: Rect, b: Rect) => {
  for (const k of ['x', 'y', 'w', 'h'] as const) expect(a[k]).toBeCloseTo(b[k], 6);
};
const inside = (r: Rect) => {
  expect(r.x).toBeGreaterThanOrEqual(-1e-9);
  expect(r.y).toBeGreaterThanOrEqual(-1e-9);
  expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
  expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
};
const rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.3 };

it('turns the frame with the photo, and back', () => {
  // The top left corner of the photo is at the top right after a quarter turn clockwise.
  close(turnView({ x: 0, y: 0, w: 0.2, h: 0.1 }), { x: 0.9, y: 0, w: 0.1, h: 0.2 });
  for (const turns of [0, 1, 2, 3] as Turns[]) close(fromView(toView(rect, turns), turns), rect);
  expect(turnedAspect(1.5, 1)).toBeCloseTo(1 / 1.5);
  expect(turnedAspect(1.5, 2)).toBe(1.5);
});

it('makes a square in pixels, not in parts', () => {
  const aspect = 4 / 3;
  const square = fitShape(WHOLE, shapeRatio('square', aspect));
  expect((square.w * aspect) / square.h).toBeCloseTo(1);
  expect(square.h).toBe(1);
  expect(square.x).toBeCloseTo(0.125);
  const original = fitShape(rect, shapeRatio('original', aspect));
  close(original, WHOLE);
  expect(fitShape(rect, shapeRatio('free', aspect))).toBe(rect);
});

it('keeps the frame inside the photo however far it is dragged', () => {
  inside(moveRect(rect, 5, -5));
  close(moveRect(rect, 5, -5), { ...rect, x: 0.5, y: 0 });
  for (const corner of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const)
    for (const ratio of [null, 0.75, 1, 2.5])
      for (const [dx, dy] of [
        [3, 3],
        [-3, 3],
        [3, -3],
        [-3, -3],
        [0.02, 0.2],
      ] as const) {
        const start = fitShape(rect, ratio);
        const out = dragCorner(start, corner, dx, dy, ratio);
        inside(out);
        expect(out.w).toBeGreaterThanOrEqual(MIN_PART - 1e-9);
        expect(out.h).toBeGreaterThanOrEqual(MIN_PART - 1e-9);
        if (ratio) expect(out.w / out.h).toBeCloseTo(ratio);
      }
});

it('leaves the opposite corner where it is', () => {
  const out = dragCorner(rect, 'topLeft', 0.1, 0.05, null);
  close(out, { x: 0.2, y: 0.25, w: 0.4, h: 0.25 });
});

it('cuts each side in steps, without dragging', () => {
  for (const side of SIDES) {
    let r: Rect = WHOLE;
    r = stepSide(stepSide(r, side, 1), side, 1);
    expect(cutAt(r, side)).toBeCloseTo(0.1);
    expect(cutAt(stepSide(r, side, -1), side)).toBeCloseTo(0.05);
    close(stepSide(WHOLE, side, -1), WHOLE);
    for (let i = 0; i < 40; i += 1) r = stepSide(r, side, 1);
    inside(r);
    expect(Math.min(r.w, r.h)).toBeCloseTo(MIN_PART);
    expect(stepSide(r, side, 1)).toBe(r);
  }
  // From an odd place onto the next round step.
  expect(cutAt(stepSide({ ...WHOLE, x: 0.12, w: 0.88 }, 'left', 1), 'left')).toBeCloseTo(0.15);
  expect(cutAt(stepSide({ ...WHOLE, x: 0.12, w: 0.88 }, 'left', -1), 'left')).toBeCloseTo(0.1);
});

it('gives whole pixels inside the picture, at least one', () => {
  expect(cropPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, { width: 101, height: 51 })).toEqual({
    originX: 25,
    originY: 26,
    width: 51,
    height: 25,
  });
  const thin = cropPixels({ x: 0.95, y: 0.95, w: 0.1, h: 0.1 }, { width: 3, height: 3 });
  expect(thin).toEqual({ originX: 2, originY: 2, width: 1, height: 1 });
});

it('takes hold of the nearest corner, else of the frame', () => {
  const frame = { x: 100, y: 100, w: 200, h: 100 };
  expect(grabAt({ x: 90, y: 110 }, frame, 24)).toBe('topLeft');
  expect(grabAt({ x: 310, y: 205 }, frame, 24)).toBe('bottomRight');
  expect(grabAt({ x: 200, y: 150 }, frame, 24)).toBe('inside');
  expect(grabAt({ x: 20, y: 20 }, frame, 24)).toBeNull();
});
