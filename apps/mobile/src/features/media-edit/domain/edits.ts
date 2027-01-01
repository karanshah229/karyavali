/**
 * Edits to one photo as a list of steps (KD-87): undo and redo move along it. Positions are parts
 * of the whole, upright, unturned photo (0 to 1), so they fit it at any size. Pure.
 */
import type { Mark } from './marks';

export type Rect = { x: number; y: number; w: number; h: number };
/** Quarter turns clockwise. */
export type Turns = 0 | 1 | 2 | 3;
/**
 * Crop, then turn; the marks (KD-87 slice 3) lie on the photo itself, so both take them along.
 * Without marks the field is left out.
 */
export type Edit = { crop: Rect; turns: Turns; marks?: readonly Mark[] };
/** Each step is the whole look after it, so that undo only moves `at`. */
export type Step = Edit;
/** `at`: how many of the steps count; the ones after it can be redone. */
export type Steps = { list: readonly Step[]; at: number };

export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const NO_EDIT: Edit = { crop: WHOLE, turns: 0 };
export const NO_STEPS: Steps = { list: [], at: 0 };

const near = (a: number, b: number) => Math.abs(a - b) < 0.0005;
export const sameRect = (a: Rect, b: Rect): boolean =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
const NO_MARKS: readonly Mark[] = [];
export const marksOf = (edit: Edit): readonly Mark[] => edit.marks ?? NO_MARKS;
/** Marks are never changed in place: the same mark is the same object. */
const sameMarks = (a: readonly Mark[], b: readonly Mark[]): boolean =>
  a.length === b.length && a.every((mark, i) => mark === b[i]);
const sameShape = (a: Edit, b: Edit): boolean => a.turns === b.turns && sameRect(a.crop, b.crop);
export const sameEdit = (a: Edit, b: Edit): boolean =>
  sameShape(a, b) && sameMarks(marksOf(a), marksOf(b));
/** Cropped or turned: the picture under the marks is another one. */
export const isReshaped = (edit: Edit): boolean => !sameShape(edit, NO_EDIT);

/** What the photo looks like now. */
export const currentEdit = (steps: Steps): Edit => steps.list[steps.at - 1] ?? NO_EDIT;

export const isEdited = (steps: Steps): boolean => !sameEdit(currentEdit(steps), NO_EDIT);
export const canUndo = (steps: Steps): boolean => steps.at > 0;
export const canRedo = (steps: Steps): boolean => steps.at < steps.list.length;

/** A new step; what had been undone is gone. Nothing changed: no step. */
export function addStep(steps: Steps, edit: Edit): Steps {
  if (sameEdit(currentEdit(steps), edit)) return steps;
  const { crop, turns, marks } = edit;
  const next: Edit = marks?.length ? { crop, turns, marks } : { crop, turns };
  const list = [...steps.list.slice(0, steps.at), next];
  return { list, at: list.length };
}
export const undo = (steps: Steps): Steps =>
  canUndo(steps) ? { ...steps, at: steps.at - 1 } : steps;
export const redo = (steps: Steps): Steps =>
  canRedo(steps) ? { ...steps, at: steps.at + 1 } : steps;

/** Names the picture under the marks: the same key gives the same picture. */
export const editKey = ({ crop, turns }: Edit): string =>
  [turns, crop.x, crop.y, crop.w, crop.h].map((n) => n.toFixed(4)).join('_');
