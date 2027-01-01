import { toView } from './crop';

import type { Edit, Rect, Turns } from './edits';

/**
 * Where a photo is drawn, cut and turned: on the screen or in the file (KD-87). Marks are kept in
 * parts of the whole, unturned photo; these sums bring them to pixels and back. Pure.
 */
export type Point = { x: number; y: number };
/** `width` and `height` in pixels of what is left after the crop and the turns. */
export type Place = { crop: Rect; turns: Turns; width: number; height: number };

export const placeOf = (edit: Edit, size: { width: number; height: number }): Place => ({
  crop: edit.crop,
  turns: edit.turns,
  width: size.width,
  height: size.height,
});

function turnPoint(p: Point, turns: number): Point {
  let { x, y } = p;
  for (let i = 0; i < turns; i += 1) [x, y] = [1 - y, x];
  return { x, y };
}

export function toPixels(p: Point, { crop, turns, width, height }: Place): Point {
  const view = toView(crop, turns);
  const at = turnPoint(p, turns);
  return { x: ((at.x - view.x) / view.w) * width, y: ((at.y - view.y) / view.h) * height };
}

export function fromPixels(p: Point, { crop, turns, width, height }: Place): Point {
  const view = toView(crop, turns);
  const at = { x: view.x + (p.x / width) * view.w, y: view.y + (p.y / height) * view.h };
  return turnPoint(at, (4 - turns) % 4);
}

/** The rectangle around two points. */
export const around = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

export const rectToPixels = (r: Rect, place: Place): Rect =>
  around(toPixels(r, place), toPixels({ x: r.x + r.w, y: r.y + r.h }, place));
export const rectFromPixels = (r: Rect, place: Place): Rect =>
  around(fromPixels(r, place), fromPixels({ x: r.x + r.w, y: r.y + r.h }, place));

/** The long side of the whole photo in these pixels: the measure for widths and letters. */
export function longSide({ crop, turns, width, height }: Place): number {
  const view = toView(crop, turns);
  return Math.max(width / view.w, height / view.h);
}
