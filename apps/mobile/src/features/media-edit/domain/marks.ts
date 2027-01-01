import { LINE_HEIGHT, textWidth, wrapText } from './mark-text';
import {
  fromPixels,
  longSide,
  rectFromPixels,
  rectToPixels,
  toPixels,
  type Place,
  type Point,
} from './place';

import type { Rect, Turns } from './edits';

/**
 * What can be put on a photo (KD-87 slice 3). Places are parts of the whole, unturned photo (0 to
 * 1); widths and letters are parts of its long side. So a mark stays on what it points at, whatever
 * is cropped, turned or made smaller. Marks are replaced, never changed. Pure.
 */
export const INKS = ['red', 'yellow', 'blue', 'white', 'black'] as const;
export type Ink = (typeof INKS)[number];
export const WIDTHS = ['thin', 'medium', 'thick'] as const;
export type Width = (typeof WIDTHS)[number];

/** `thick`: the width as a part of the photo's long side. */
type Line = { ink: Ink; width: Width; thick: number };
export type Mark = { id: number } & (
  | ({ kind: 'draw'; points: readonly Point[] } & Line)
  | ({ kind: 'arrow'; from: Point; to: Point } & Line)
  | ({ kind: 'box'; rect: Rect } & Line)
  /** `at`: its middle. `up`: how the photo was turned when it was written. `room`: line length. */
  | { kind: 'text'; ink: Ink; text: string; at: Point; size: number; room: number; up: Turns }
  | { kind: 'hide'; rect: Rect }
);
export type MarkKind = Mark['kind'];
export type Tool = MarkKind;
export type Look = { ink: Ink; width: Width };

/** Of the long side of what is on screen while drawing. */
const THICK: Record<Width, number> = { thin: 0.008, medium: 0.015, thick: 0.028 };
const LETTERS = 0.055;
const SMALLEST_LETTERS = 0.02;
const LARGEST_LETTERS = 0.4;
/** One press of a button or an arrow key, of the long side on screen. */
export const MARK_STEP = 0.03;
/** The smallest box or block, in parts of the long side on screen. */
const LEAST = 0.02;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const shown = ({ width, height }: Place) => Math.max(width, height);
export const stepIn = (place: Place): number => shown(place) * MARK_STEP;

export function lineOf({ ink, width }: Look, place: Place): Line {
  return { ink, width, thick: (THICK[width] * shown(place)) / longSide(place) };
}

export const nextMarkId = (marks: readonly Mark[]): number =>
  marks.reduce((most, { id }) => Math.max(most, id), 0) + 1;

/** In pixels: the lines of a Text mark and the size of the block they make, before any turn. */
export function textBlock(mark: Extract<Mark, { kind: 'text' }>, place: Place) {
  const size = mark.size * longSide(place);
  const lines = wrapText(mark.text, mark.room);
  return {
    size,
    lines,
    w: Math.max(0.6, ...lines.map(textWidth)) * size,
    h: lines.length * LINE_HEIGHT * size,
    turns: ((place.turns - mark.up + 4) % 4) as Turns,
  };
}

/** The pixels around a mark, without the width of its line. */
export function boundsOf(mark: Mark, place: Place): Rect {
  switch (mark.kind) {
    case 'box':
    case 'hide':
      return rectToPixels(mark.rect, place);
    case 'text': {
      const { x, y } = toPixels(mark.at, place);
      const block = textBlock(mark, place);
      const [w, h] = block.turns % 2 === 1 ? [block.h, block.w] : [block.w, block.h];
      return { x: x - w / 2, y: y - h / 2, w, h };
    }
    default: {
      const points = mark.kind === 'arrow' ? [mark.from, mark.to] : mark.points;
      const at = points.map((p) => toPixels(p, place));
      const x = Math.min(...at.map((p) => p.x));
      const y = Math.min(...at.map((p) => p.y));
      return {
        x,
        y,
        w: Math.max(...at.map((p) => p.x)) - x,
        h: Math.max(...at.map((p) => p.y)) - y,
      };
    }
  }
}

/** Not cropped away. */
export function isShown(mark: Mark, place: Place): boolean {
  const b = boundsOf(mark, place);
  return b.x < place.width && b.y < place.height && b.x + b.w > 0 && b.y + b.h > 0;
}

const inside = (p: Point, place: Place): Point => ({
  x: clamp(p.x, 0, place.width),
  y: clamp(p.y, 0, place.height),
});

/** Moves by pixels; its middle stays on what is left of the photo. */
export function moveMark(mark: Mark, dx: number, dy: number, place: Place): Mark {
  const b = boundsOf(mark, place);
  const middle = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const goal = inside({ x: middle.x + dx, y: middle.y + dy }, place);
  const [byX, byY] = [goal.x - middle.x, goal.y - middle.y];
  if (Math.abs(byX) < 1e-6 && Math.abs(byY) < 1e-6) return mark;
  const a = fromPixels({ x: 0, y: 0 }, place);
  const z = fromPixels({ x: byX, y: byY }, place);
  const move = <P extends Point>(p: P): P => ({ ...p, x: p.x + z.x - a.x, y: p.y + z.y - a.y });
  switch (mark.kind) {
    case 'draw':
      return { ...mark, points: mark.points.map(move) };
    case 'arrow':
      return { ...mark, from: move(mark.from), to: move(mark.to) };
    case 'text':
      return { ...mark, at: move(mark.at) };
    default:
      return { ...mark, rect: move(mark.rect) };
  }
}

export type Handle = 'from' | 'to' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

/** Where a chosen mark can be taken hold of to change its size, in pixels. */
export function handlesOf(mark: Mark, place: Place): { handle: Handle; x: number; y: number }[] {
  if (mark.kind === 'draw') return [];
  if (mark.kind === 'arrow')
    return [
      { handle: 'from', ...toPixels(mark.from, place) },
      { handle: 'to', ...toPixels(mark.to, place) },
    ];
  const { x, y, w, h } = boundsOf(mark, place);
  const last = { handle: 'bottomRight' as const, x: x + w, y: y + h };
  if (mark.kind === 'text') return [last];
  return [
    { handle: 'topLeft', x, y },
    { handle: 'topRight', x: x + w, y },
    { handle: 'bottomLeft', x, y: y + h },
    last,
  ];
}

const withLetters = (mark: Extract<Mark, { kind: 'text' }>, factor: number): Mark => {
  const size = clamp(mark.size * factor, SMALLEST_LETTERS / 2, LARGEST_LETTERS);
  return Math.abs(size - mark.size) < 1e-6 ? mark : { ...mark, size };
};

/** A handle is dragged to this pixel. */
export function dragHandle(mark: Mark, handle: Handle, to: Point, place: Place): Mark {
  const goal = inside(to, place);
  switch (mark.kind) {
    case 'draw':
      return mark;
    case 'arrow':
      return { ...mark, [handle === 'from' ? 'from' : 'to']: fromPixels(goal, place) };
    case 'text': {
      const b = boundsOf(mark, place);
      const middle = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const before = Math.hypot(b.w / 2, b.h / 2);
      return withLetters(mark, Math.hypot(to.x - middle.x, to.y - middle.y) / before);
    }
    default: {
      const b = rectToPixels(mark.rect, place);
      const least = shown(place) * LEAST;
      const left = handle === 'topLeft' || handle === 'bottomLeft';
      const top = handle === 'topLeft' || handle === 'topRight';
      const [right, bottom] = [b.x + b.w, b.y + b.h];
      const x = left ? Math.min(goal.x, right - least) : b.x;
      const y = top ? Math.min(goal.y, bottom - least) : b.y;
      const w = (left ? right : Math.max(goal.x, b.x + least)) - x;
      const h = (top ? bottom : Math.max(goal.y, b.y + least)) - y;
      return { ...mark, rect: rectFromPixels({ x, y, w, h }, place) };
    }
  }
}

/**
 * One press larger (1) or smaller (-1), to the sides (`across`) and in height (`along`). An arrow
 * gets longer or shorter at its tip, a text larger or smaller.
 */
export function resizeMark(mark: Mark, across: number, along: number, place: Place): Mark {
  const step = stepIn(place);
  const by = across || along;
  switch (mark.kind) {
    case 'draw':
      return mark;
    case 'text':
      return withLetters(mark, by > 0 ? 1.15 : 1 / 1.15);
    case 'arrow': {
      const [from, to] = [toPixels(mark.from, place), toPixels(mark.to, place)];
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const goal = Math.max(step, length + by * step);
      const tip = {
        x: from.x + ((to.x - from.x) / length) * goal,
        y: from.y + ((to.y - from.y) / length) * goal,
      };
      const kept = inside(tip, place);
      // At the edge it would bend instead of growing.
      if (by > 0 && Math.hypot(kept.x - tip.x, kept.y - tip.y) > 0.5) return mark;
      return { ...mark, to: fromPixels(tip, place) };
    }
    default: {
      const b = rectToPixels(mark.rect, place);
      const least = shown(place) * LEAST;
      const w = clamp(b.w + across * step, Math.min(least, b.w), Math.max(place.width, b.w));
      const h = clamp(b.h + along * step, Math.min(least, b.h), Math.max(place.height, b.h));
      if (Math.abs(w - b.w) < 1e-6 && Math.abs(h - b.h) < 1e-6) return mark;
      // From its middle, but never over the edge.
      const x = clamp(b.x + (b.w - w) / 2, Math.min(0, b.x), Math.max(0, place.width - w));
      const y = clamp(b.y + (b.h - h) / 2, Math.min(0, b.y), Math.max(0, place.height - h));
      return { ...mark, rect: rectFromPixels({ x, y, w, h }, place) };
    }
  }
}

/** The tip of an arrow moves by pixels (Shift and the arrow keys). */
export function moveTip(mark: Mark, dx: number, dy: number, place: Place): Mark {
  if (mark.kind !== 'arrow') return mark;
  const tip = toPixels(mark.to, place);
  return dragHandle(mark, 'to', { x: tip.x + dx, y: tip.y + dy }, place);
}

/** An eighth of a turn to the right around its middle. */
export function turnArrow(mark: Mark, place: Place): Mark {
  if (mark.kind !== 'arrow') return mark;
  const [from, to] = [toPixels(mark.from, place), toPixels(mark.to, place)];
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const turn = (p: Point): Point => {
    const [x, y] = [p.x - middle.x, p.y - middle.y];
    return fromPixels(
      { x: middle.x + (x - y) * Math.SQRT1_2, y: middle.y + (x + y) * Math.SQRT1_2 },
      place,
    );
  };
  return { ...mark, from: turn(from), to: turn(to) };
}

/** Another colour or width; what the mark doesn't have is left out. */
export function restyle(mark: Mark, look: Partial<Look>, place: Place): Mark {
  if (mark.kind === 'hide') return mark;
  if (mark.kind === 'text') return look.ink ? { ...mark, ink: look.ink } : mark;
  const line = lineOf({ ink: look.ink ?? mark.ink, width: look.width ?? mark.width }, place);
  return look.width ? { ...mark, ...line } : { ...mark, ink: line.ink };
}

/** In the middle of what is on screen; the next one a little lower, or they would cover each other. */
export function markInMiddle(
  kind: 'arrow' | 'box' | 'hide',
  look: Look,
  marks: readonly Mark[],
  place: Place,
): Mark {
  const id = nextMarkId(marks);
  const short = Math.min(place.width, place.height);
  const shift = ((marks.length % 5) * short) / 20;
  const [x, y] = [place.width / 2 + shift, place.height / 2 + shift];
  if (kind === 'arrow') {
    const reach = short * 0.15;
    return {
      id,
      kind,
      from: fromPixels({ x: x - reach, y: y + reach }, place),
      to: fromPixels({ x: x + reach, y: y - reach }, place),
      ...lineOf(look, place),
    };
  }
  const w = place.width * 0.4;
  const h = kind === 'hide' ? short * 0.12 : short * 0.3;
  const rect = rectFromPixels({ x: x - w / 2, y: y - h / 2, w, h }, place);
  return kind === 'hide' ? { id, kind, rect } : { id, kind, rect, ...lineOf(look, place) };
}

/** Written in the middle, upright as the photo is turned now, and small enough to fit. */
export function textMark(text: string, ink: Ink, marks: readonly Mark[], place: Place): Mark {
  const long = longSide(place);
  let size = (LETTERS * shown(place)) / long;
  const least = (SMALLEST_LETTERS * shown(place)) / long;
  const roomFor = (s: number) => Math.max(2, (place.width * 0.9) / (s * long));
  while (
    size > least &&
    wrapText(text, roomFor(size)).length * LINE_HEIGHT * size * long > place.height * 0.9
  )
    size *= 0.9;
  return {
    id: nextMarkId(marks),
    kind: 'text',
    ink,
    text,
    at: fromPixels({ x: place.width / 2, y: place.height / 2 }, place),
    size,
    room: roomFor(size),
    up: place.turns,
  };
}

export const replaceMark = (marks: readonly Mark[], mark: Mark): readonly Mark[] =>
  marks.some(({ id }) => id === mark.id)
    ? marks.map((old) => (old.id === mark.id ? mark : old))
    : [...marks, mark];
