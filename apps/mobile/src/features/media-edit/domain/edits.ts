/**
 * Edits to one photo as a list of steps (KD-87): undo and redo move along it. Positions are parts
 * of the whole, upright, unturned photo (0 to 1), so they fit it at any size. Pure.
 */
export type Rect = { x: number; y: number; w: number; h: number };
/** Quarter turns clockwise. */
export type Turns = 0 | 1 | 2 | 3;
/** Crop, then turn. Later slices add their own kinds of step. */
export type Edit = { crop: Rect; turns: Turns };
export type Step = { kind: 'crop' } & Edit;
/** `at`: how many of the steps count; the ones after it can be redone. */
export type Steps = { list: readonly Step[]; at: number };

export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const NO_EDIT: Edit = { crop: WHOLE, turns: 0 };
export const NO_STEPS: Steps = { list: [], at: 0 };

const near = (a: number, b: number) => Math.abs(a - b) < 0.0005;
export const sameRect = (a: Rect, b: Rect): boolean =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
export const sameEdit = (a: Edit, b: Edit): boolean =>
  a.turns === b.turns && sameRect(a.crop, b.crop);

/** What the photo looks like now. */
export function currentEdit(steps: Steps): Edit {
  const last = steps.list[steps.at - 1];
  return last ? { crop: last.crop, turns: last.turns } : NO_EDIT;
}

export const isEdited = (steps: Steps): boolean => !sameEdit(currentEdit(steps), NO_EDIT);
export const canUndo = (steps: Steps): boolean => steps.at > 0;
export const canRedo = (steps: Steps): boolean => steps.at < steps.list.length;

/** A new step; what had been undone is gone. Nothing changed: no step. */
export function addStep(steps: Steps, edit: Edit): Steps {
  if (sameEdit(currentEdit(steps), edit)) return steps;
  const list = [...steps.list.slice(0, steps.at), { kind: 'crop' as const, ...edit }];
  return { list, at: list.length };
}
export const undo = (steps: Steps): Steps =>
  canUndo(steps) ? { ...steps, at: steps.at - 1 } : steps;
export const redo = (steps: Steps): Steps =>
  canRedo(steps) ? { ...steps, at: steps.at + 1 } : steps;

/** Names the look of a photo: the same key gives the same picture. */
export const editKey = ({ crop, turns }: Edit): string =>
  [turns, crop.x, crop.y, crop.w, crop.h].map((n) => n.toFixed(4)).join('_');
