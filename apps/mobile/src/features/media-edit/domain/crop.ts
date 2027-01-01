import type { Rect, Turns } from './edits';

/**
 * The sums behind the crop editor (KD-87). The editor works on the photo as it is turned on screen
 * ("view"); edits are kept for the unturned photo. Pure.
 */
export type Shape = 'free' | 'original' | 'square';
export type Side = 'left' | 'top' | 'right' | 'bottom';
export type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

export const SIDES: readonly Side[] = ['left', 'top', 'right', 'bottom'];
/** The smallest frame, as a part of the photo. */
export const MIN_PART = 0.1;
/** One press of − or +. */
export const SIDE_STEP = 0.05;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Width by height after quarter turns. */
export const turnedAspect = (aspect: number, turns: Turns): number =>
  turns % 2 === 1 ? 1 / aspect : aspect;

/** One quarter turn clockwise, with everything on the photo. */
const turnOnce = (r: Rect): Rect => ({ x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w });

export function toView(rect: Rect, turns: Turns): Rect {
  let out = rect;
  for (let i = 0; i < turns; i += 1) out = turnOnce(out);
  return out;
}
export const fromView = (rect: Rect, turns: Turns): Rect =>
  toView(rect, ((4 - turns) % 4) as Turns);

export const nextTurn = (turns: Turns): Turns => ((turns + 1) % 4) as Turns;
export const turnView = (rect: Rect): Rect => turnOnce(rect);

/** Width by height of the frame in parts of the photo; null: any. */
export function shapeRatio(shape: Shape, viewAspect: number): number | null {
  if (shape === 'free') return null;
  return shape === 'original' ? 1 : 1 / viewAspect;
}

/** The largest frame of that shape, as near as possible to where the frame is. */
export function fitShape(rect: Rect, ratio: number | null): Rect {
  if (ratio === null) return rect;
  const w = Math.min(1, ratio);
  const h = Math.min(1, 1 / ratio);
  return {
    x: clamp(rect.x + rect.w / 2 - w / 2, 0, 1 - w),
    y: clamp(rect.y + rect.h / 2 - h / 2, 0, 1 - h),
    w,
    h,
  };
}

/** The whole frame moves; it stops at the edges. */
export const moveRect = (rect: Rect, dx: number, dy: number): Rect => ({
  ...rect,
  x: clamp(rect.x + dx, 0, 1 - rect.w),
  y: clamp(rect.y + dy, 0, 1 - rect.h),
});

/** One corner moves, the opposite one stays. With a ratio the shape is kept. */
export function dragCorner(
  rect: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  ratio: number | null,
): Rect {
  const left = corner === 'topLeft' || corner === 'bottomLeft';
  const top = corner === 'topLeft' || corner === 'topRight';
  const roomW = left ? rect.x + rect.w : 1 - rect.x;
  const roomH = top ? rect.y + rect.h : 1 - rect.y;
  let w = clamp(rect.w + (left ? -dx : dx), MIN_PART, roomW);
  let h = clamp(rect.h + (top ? -dy : dy), MIN_PART, roomH);
  if (ratio !== null) {
    // Follow whichever way the finger went further, then stay inside the photo.
    if (Math.abs(w - rect.w) < Math.abs(h - rect.h)) w = h * ratio;
    const least = Math.max(MIN_PART, MIN_PART * ratio);
    w = Math.min(Math.max(w, least), roomW, roomH * ratio);
    h = w / ratio;
  }
  return {
    x: left ? rect.x + rect.w - w : rect.x,
    y: top ? rect.y + rect.h - h : rect.y,
    w,
    h,
  };
}

/** How much is cut off at a side, as a part of the photo. */
export function cutAt(rect: Rect, side: Side): number {
  if (side === 'left') return rect.x;
  if (side === 'top') return rect.y;
  return side === 'right' ? 1 - rect.x - rect.w : 1 - rect.y - rect.h;
}

/** Cuts one step more (1) or less (-1) at a side, onto round steps, so it works without dragging. */
export function stepSide(rect: Rect, side: Side, direction: 1 | -1): Rect {
  const across = side === 'left' || side === 'right';
  const now = cutAt(rect, side);
  const slack = 1e-6;
  const steps =
    direction > 0
      ? Math.floor(now / SIDE_STEP + slack) + 1
      : Math.ceil(now / SIDE_STEP - slack) - 1;
  const size = across ? rect.w : rect.h;
  const cut = clamp(steps * SIDE_STEP, 0, now + size - MIN_PART);
  // Already as small as it may be: "more" must not make it larger.
  if (direction > 0 && cut <= now) return rect;
  const by = cut - now;
  if (side === 'left') return { ...rect, x: rect.x + by, w: rect.w - by };
  if (side === 'top') return { ...rect, y: rect.y + by, h: rect.h - by };
  return across ? { ...rect, w: rect.w - by } : { ...rect, h: rect.h - by };
}

/** The pixels a crop stands for, inside the picture and never empty. */
export function cropPixels(crop: Rect, size: { width: number; height: number }) {
  const originX = clamp(Math.round(crop.x * size.width), 0, size.width - 1);
  const originY = clamp(Math.round(crop.y * size.height), 0, size.height - 1);
  return {
    originX,
    originY,
    width: clamp(Math.round(crop.w * size.width), 1, size.width - originX),
    height: clamp(Math.round(crop.h * size.height), 1, size.height - originY),
  };
}

/** Which part of the frame a touch is for: a corner within reach, else the inside, else nothing. */
export function grabAt(
  point: { x: number; y: number },
  frame: { x: number; y: number; w: number; h: number },
  reach: number,
): Corner | 'inside' | null {
  const corners: [Corner, number, number][] = [
    ['topLeft', frame.x, frame.y],
    ['topRight', frame.x + frame.w, frame.y],
    ['bottomLeft', frame.x, frame.y + frame.h],
    ['bottomRight', frame.x + frame.w, frame.y + frame.h],
  ];
  let best: Corner | null = null;
  let distance = reach;
  for (const [corner, x, y] of corners) {
    const d = Math.max(Math.abs(point.x - x), Math.abs(point.y - y));
    if (d <= distance) {
      best = corner;
      distance = d;
    }
  }
  if (best) return best;
  const inside =
    point.x >= frame.x &&
    point.x <= frame.x + frame.w &&
    point.y >= frame.y &&
    point.y <= frame.y + frame.h;
  return inside ? 'inside' : null;
}
