import {
  dragCorner,
  fitShape,
  fromView,
  moveRect,
  nextTurn,
  shapeRatio,
  SIDE_STEP,
  stepSide,
  toView,
  turnedAspect,
  turnView,
  type Corner,
  type Shape,
  type Side,
} from './crop';
import { sameRect, type Edit, type Rect, type Turns } from './edits';

/** What the crop editor shows: the frame on the photo as it is turned now, and the shape it keeps. */
export type Look = { rect: Rect; turns: Turns; shape: Shape };
export type CropSession = {
  /** Width by height of the upright, unturned photo. */
  aspect: number;
  /** Every look so far; the last one counts. Undo goes back one. */
  looks: readonly [Look, ...Look[]];
  drag: { part: Corner | 'inside'; rect: Rect } | null;
};
export type CropAction =
  | { type: 'grab'; part: Corner | 'inside' }
  /** How far since the grab, in parts of the photo. */
  | { type: 'drag'; dx: number; dy: number }
  | { type: 'drop' }
  | { type: 'shape'; shape: Shape }
  | { type: 'turn' }
  | { type: 'side'; side: Side; direction: 1 | -1 }
  | { type: 'arrow'; dx: number; dy: number; resize: boolean }
  | { type: 'undo' };

export const startCrop = ({ aspect, edit }: { aspect: number; edit: Edit }): CropSession => ({
  aspect,
  looks: [{ rect: toView(edit.crop, edit.turns), turns: edit.turns, shape: 'free' }],
  drag: null,
});

const settled = ({ looks }: CropSession): Look => looks[looks.length - 1]!;

/** What is on screen now, also in the middle of a drag. */
export const currentLook = (s: CropSession): Look =>
  s.drag ? { ...settled(s), rect: s.drag.rect } : settled(s);

export function croppedEdit(s: CropSession): Edit {
  const { rect, turns } = currentLook(s);
  return { crop: fromView(rect, turns), turns };
}

export function cropReducer(s: CropSession, action: CropAction): CropSession {
  const look = settled(s);
  const viewAspect = turnedAspect(s.aspect, look.turns);
  const ratio = shapeRatio(look.shape, viewAspect);
  const to = (next: Partial<Look>): CropSession => {
    const after = { ...look, ...next };
    const same =
      after.turns === look.turns && after.shape === look.shape && sameRect(after.rect, look.rect);
    return { ...s, drag: null, looks: same ? s.looks : [...s.looks, after] };
  };
  switch (action.type) {
    case 'grab':
      return { ...s, drag: { part: action.part, rect: look.rect } };
    case 'drag': {
      if (!s.drag) return s;
      const { part } = s.drag;
      const { dx, dy } = action;
      const rect =
        part === 'inside'
          ? moveRect(look.rect, dx, dy)
          : dragCorner(look.rect, part, dx, dy, ratio);
      return { ...s, drag: { part, rect } };
    }
    case 'drop':
      return s.drag ? to({ rect: s.drag.rect }) : s;
    case 'shape':
      return to({
        shape: action.shape,
        rect: fitShape(look.rect, shapeRatio(action.shape, viewAspect)),
      });
    case 'turn':
      return to({ turns: nextTurn(look.turns), rect: turnView(look.rect) });
    case 'side':
      // One side alone can't keep a shape.
      return to({ shape: 'free', rect: stepSide(look.rect, action.side, action.direction) });
    case 'arrow': {
      const dx = action.dx * SIDE_STEP;
      const dy = action.dy * SIDE_STEP;
      return to({
        rect: action.resize
          ? dragCorner(look.rect, 'bottomRight', dx, dy, ratio)
          : moveRect(look.rect, dx, dy),
      });
    }
    case 'undo': {
      const [first, ...rest] = s.looks;
      return { ...s, drag: null, looks: [first, ...rest.slice(0, -1)] };
    }
  }
}
