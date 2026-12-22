/** A view's place in the window (measureInWindow). */
export type Box = { y: number; height: number };

/** Space kept between a comment being answered and the edges of the visible area. */
export const ANCHOR_MARGIN = 8;

/**
 * How far to scroll the task up when the pinned composer's field opens the keyboard (KD-38).
 *
 * - `lift`: how far the composer moves up (keyboard height less the bottom safe area; 0 when the
 *   keyboard is already open).
 * - No comment to keep in view: the whole `lift`, so what sat just above the composer still does
 *   (as chat apps do).
 * - A reply or edit (`anchor` = that comment's row): only as far as needed for the row to clear
 *   the composer in its new place, never so far that its top leaves the scroll view (`view`).
 */
export function keyboardLift(input: {
  lift: number;
  view: Box | null;
  dock: Box | null;
  anchor: Box | null;
}): number {
  const { view, dock, anchor } = input;
  const lift = Math.max(0, input.lift);
  if (!anchor || !view || !dock) return lift;
  const dockTop = dock.y - lift;
  const needed = anchor.y + anchor.height + ANCHOR_MARGIN - dockTop;
  const room = anchor.y - view.y - ANCHOR_MARGIN;
  return Math.max(0, Math.min(needed, room));
}
