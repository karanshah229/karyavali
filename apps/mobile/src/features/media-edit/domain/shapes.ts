import { LINE_HEIGHT } from './mark-text';
import { boundsOf, isShown, textBlock, type Ink, type Mark } from './marks';
import { longSide, toPixels, type Place, type Point } from './place';

/**
 * Marks as plain shapes in pixels (KD-87 slice 3). The preview (react-native-svg), the browser's
 * canvas and the phone's file all draw exactly these, in this order, so what you see is what is
 * saved. Pure.
 */
export type Shape =
  /** A line with round ends, in the notation of SVG paths. */
  | { kind: 'line'; d: string; color: string; width: number }
  /** Filled, on whole pixels. */
  | { kind: 'block'; x: number; y: number; w: number; h: number; color: string }
  /** Bold letters, each line centred on `x`, turned by `turn` degrees around (`cx`, `cy`). */
  | {
      kind: 'text';
      lines: { text: string; x: number; y: number }[];
      size: number;
      color: string;
      edge: string;
      edgeWidth: number;
      turn: number;
      cx: number;
      cy: number;
    };

export const INK_COLOR: Record<Ink, string> = {
  red: '#e0281a',
  yellow: '#f5c451',
  blue: '#0062c4',
  white: '#ffffff',
  black: '#000000',
};
/** The thin edge that keeps a mark visible on a photo of the same colour. */
const EDGE_COLOR: Record<Ink, string> = {
  red: '#ffffff',
  yellow: '#000000',
  blue: '#ffffff',
  white: '#000000',
  black: '#ffffff',
};
export const HIDE_COLOR = '#000000';
/** The edge on both sides of a line together, as a part of its width. */
const EDGE = 0.6;
export const FONT_FAMILY = 'system-ui, sans-serif';

const n = (value: number) => String(Math.round(value * 100) / 100);
const at = ({ x, y }: Point) => `${n(x)} ${n(y)}`;

/** Through the middles between the points, so that a drawn line has no corners. */
export function smoothPath(points: readonly Point[]): string {
  const first = points[0]!;
  if (points.length < 3) {
    const last = points[points.length - 1]!;
    return `M${at(first)}L${at(last)}`;
  }
  let d = `M${at(first)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [p, next] = [points[i]!, points[i + 1]!];
    d += `Q${at(p)} ${at({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 })}`;
  }
  return `${d}L${at(points[points.length - 1]!)}`;
}

function arrowPath(from: Point, to: Point, width: number): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const head = Math.min(width * 4.5, length * 0.6);
  const [dx, dy] = [(from.x - to.x) / length, (from.y - to.y) / length];
  const barb = (angle: number): Point => ({
    x: to.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) * head,
    y: to.y + (dx * Math.sin(angle) + dy * Math.cos(angle)) * head,
  });
  return `M${at(from)}L${at(to)}M${at(barb(0.6))}L${at(to)}L${at(barb(-0.6))}`;
}

function shapesOfOne(mark: Mark, place: Place): Shape[] {
  if (mark.kind === 'hide') {
    // Outwards onto whole pixels, and one more: no pixel under it is only partly covered.
    const b = boundsOf(mark, place);
    const x = Math.floor(b.x) - 1;
    const y = Math.floor(b.y) - 1;
    const w = Math.ceil(b.x + b.w) + 1 - x;
    const h = Math.ceil(b.y + b.h) + 1 - y;
    const edge = Math.max(1, Math.round(longSide(place) * 0.0015));
    return [
      {
        kind: 'block',
        x: x - edge,
        y: y - edge,
        w: w + 2 * edge,
        h: h + 2 * edge,
        color: '#ffffff',
      },
      { kind: 'block', x, y, w, h, color: HIDE_COLOR },
    ];
  }
  const color = INK_COLOR[mark.ink];
  const edge = EDGE_COLOR[mark.ink];
  if (mark.kind === 'text') {
    const { x: cx, y: cy } = toPixels(mark.at, place);
    const { size, lines, h, turns } = textBlock(mark, place);
    return [
      {
        kind: 'text',
        lines: lines
          .map((text, i) => ({ text, x: cx, y: cy - h / 2 + (i * LINE_HEIGHT + 0.925) * size }))
          .filter(({ text }) => text !== ''),
        size,
        color,
        edge,
        edgeWidth: size * 0.18,
        turn: turns * 90,
        cx,
        cy,
      },
    ];
  }
  const width = mark.thick * longSide(place);
  let d: string;
  if (mark.kind === 'draw') d = smoothPath(mark.points.map((p) => toPixels(p, place)));
  else if (mark.kind === 'arrow')
    d = arrowPath(toPixels(mark.from, place), toPixels(mark.to, place), width);
  else {
    const { x, y, w, h } = boundsOf(mark, place);
    d = `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  }
  return [
    { kind: 'line', d, color: edge, width: width * (1 + EDGE) },
    { kind: 'line', d, color, width },
  ];
}

export const shapesOf = (marks: readonly Mark[], place: Place): Shape[] =>
  marks.filter((mark) => isShown(mark, place)).flatMap((mark) => shapesOfOne(mark, place));
