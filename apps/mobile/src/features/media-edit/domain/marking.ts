import {
  boundsOf,
  dragHandle,
  handlesOf,
  isShown,
  lineOf,
  moveMark,
  nextMarkId,
  type Handle,
  type Look,
  type Mark,
  type Tool,
} from './marks';
import {
  around,
  fromPixels,
  longSide,
  rectFromPixels,
  toPixels,
  type Place,
  type Point,
} from './place';

/**
 * A finger or the mouse on the photo (KD-87 slice 3): which mark it is on, and what a drag makes or
 * changes. All points are pixels of the photo on screen. Pure.
 */
export type Drag = {
  /** As it looks now; it becomes a step when the finger is lifted. */
  mark: Mark;
  how: 'draw' | 'new' | 'move' | Handle;
  from: Point;
  /** The mark as it was taken hold of. */
  start: Mark;
  moved: boolean;
};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/** How far a point is from what is really drawn; 0 on a text or a block. */
function toInk(mark: Mark, p: Point, place: Place): number {
  if (mark.kind === 'text' || mark.kind === 'hide') {
    const { x, y, w, h } = boundsOf(mark, place);
    return Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h));
  }
  let line: Point[];
  if (mark.kind === 'box') {
    const { x, y, w, h } = boundsOf(mark, place);
    line = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
      { x, y },
    ];
  } else {
    const points = mark.kind === 'arrow' ? [mark.from, mark.to] : mark.points;
    line = points.map((point) => toPixels(point, place));
  }
  let least = distance(p, line[0]!);
  for (let i = 1; i < line.length; i += 1)
    least = Math.min(least, toSegment(p, line[i - 1]!, line[i]!));
  return Math.max(0, least - (mark.thick * longSide(place)) / 2);
}

/** The topmost mark drawn within `reach` of the point. */
export function inkAt(
  marks: readonly Mark[],
  p: Point,
  place: Place,
  reach: number,
): Mark | undefined {
  return marks.findLast((mark) => isShown(mark, place) && toInk(mark, p, place) <= reach);
}

/** For a tap: also the inside of a box or a circle, the smallest first. */
export function markAt(
  marks: readonly Mark[],
  p: Point,
  place: Place,
  reach: number,
): Mark | undefined {
  const drawn = inkAt(marks, p, place, reach);
  if (drawn) return drawn;
  return marks
    .filter((mark) => isShown(mark, place))
    .map((mark) => ({ mark, b: boundsOf(mark, place) }))
    .filter(({ b }) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h)
    .sort((one, other) => one.b.w * one.b.h - other.b.w * other.b.h)[0]?.mark;
}

/**
 * What a drag from this point is for: a handle of the chosen mark, the chosen mark, a new mark of
 * the tool, or another mark. Draw always draws. Null: nothing (the photos can be paged).
 */
export function startDrag(
  {
    tool,
    marks,
    selected,
    look,
  }: { tool: Tool | null; marks: readonly Mark[]; selected: Mark | null; look: Look },
  at: Point,
  place: Place,
  reach: number,
): Drag | null {
  const take = (mark: Mark, how: Drag['how']): Drag => ({
    mark,
    how,
    from: at,
    start: mark,
    moved: false,
  });
  if (selected) {
    const near = handlesOf(selected, place)
      .map((h) => ({ ...h, far: distance(h, at) }))
      .filter(({ far }) => far <= reach)
      .sort((a, b) => a.far - b.far)[0];
    if (near) return take(selected, near.handle);
    const b = boundsOf(selected, place);
    if (
      toInk(selected, at, place) <= reach / 2 ||
      (selected.kind === 'box' &&
        at.x >= b.x &&
        at.x <= b.x + b.w &&
        at.y >= b.y &&
        at.y <= b.y + b.h)
    )
      return take(selected, 'move');
  }
  const on = tool && tool !== 'draw' ? inkAt(marks, at, place, reach / 3) : undefined;
  if (on) return take(on, 'move');
  if (!tool || tool === 'text') return null;
  // A line may start beside the photo; a mark may not.
  const start = fromPixels(
    {
      x: Math.min(place.width, Math.max(0, at.x)),
      y: Math.min(place.height, Math.max(0, at.y)),
    },
    place,
  );
  const id = nextMarkId(marks);
  if (tool === 'draw')
    return take({ id, kind: tool, points: [start], ...lineOf(look, place) }, 'draw');
  if (tool === 'arrow')
    return take({ id, kind: tool, from: start, to: start, ...lineOf(look, place) }, 'new');
  const rect = { ...start, w: 0, h: 0 };
  return take(
    tool === 'hide' ? { id, kind: tool, rect } : { id, kind: tool, rect, ...lineOf(look, place) },
    'new',
  );
}

/** Points closer than this, in pixels, make a line no better. */
const CLOSE = 2;

export function moveDrag(drag: Drag, to: Point, place: Place): Drag {
  const { how, from, start, mark } = drag;
  const next = (changed: Mark): Drag => ({ ...drag, mark: changed, moved: true });
  if (how === 'move') return next(moveMark(start, to.x - from.x, to.y - from.y, place));
  const goal = {
    x: Math.min(place.width, Math.max(0, to.x)),
    y: Math.min(place.height, Math.max(0, to.y)),
  };
  if (how === 'draw') {
    if (mark.kind !== 'draw') return drag;
    const last = toPixels(mark.points[mark.points.length - 1]!, place);
    if (distance(last, goal) < CLOSE) return drag;
    return next({ ...mark, points: [...mark.points, fromPixels(goal, place)] });
  }
  if (how === 'new') {
    if (mark.kind === 'arrow') return next({ ...mark, to: fromPixels(goal, place) });
    if (mark.kind === 'box' || mark.kind === 'hide') {
      const corner = {
        x: Math.min(place.width, Math.max(0, from.x)),
        y: Math.min(place.height, Math.max(0, from.y)),
      };
      return next({ ...mark, rect: rectFromPixels(around(corner, goal), place) });
    }
    return drag;
  }
  return next(dragHandle(start, how, to, place));
}

/** A new arrow, box or block smaller than this was a slip of the finger. */
const SLIP = 10;

/** The mark to keep, or null when nothing was made or changed. */
export function endDrag({ how, mark, moved }: Drag, place: Place): Mark | null {
  if (!moved) return null;
  if (how !== 'new') return mark;
  const { w, h } = boundsOf(mark, place);
  return Math.hypot(w, h) < SLIP ? null : mark;
}
