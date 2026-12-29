/**
 * J15 Calendar: the month grid collapses to the selected week while the agenda is scrolled down,
 * and comes back as the full month at the top (owner feedback F-5g / D6).
 *
 * The grid sits above the agenda's scroll view, so collapsing it makes the scroll view taller by
 * `hiddenH`. If the agenda then no longer reaches the current offset, the scroll view clamps to
 * the top without a scroll event and the month never came back. So we only collapse when the
 * agenda stays scrollable at this offset, and we expand at the top (with a small hysteresis gap)
 * or whenever the agenda cannot scroll at all.
 *
 * Never while a finger drags the agenda: the scroll view moves with the grid, so Android would take
 * that as the finger moving, and a quick flick threw the agenda back to the top.
 */
export const COLLAPSE_AT = 24;
export const EXPAND_AT = 4;

export type AgendaScroll = {
  /** Scroll offset of the agenda (negative during an iOS pull at the top). */
  offsetY: number;
  /** Height of the agenda's content. */
  contentH: number;
  /** Visible height of the agenda's scroll view as currently laid out. */
  viewportH: number;
  /** Height the grid loses when it collapses to one week (0 when nothing would hide). */
  hiddenH: number;
  /** A finger is dragging the agenda. */
  dragging?: boolean;
};

export function nextCalendarShrunk(shrunk: boolean, s: AgendaScroll): boolean {
  if (s.dragging) return shrunk;
  if (shrunk) return s.offsetY > EXPAND_AT && s.contentH > s.viewportH;
  if (s.offsetY <= COLLAPSE_AT || s.hiddenH <= 0) return false;
  return s.contentH - (s.viewportH + s.hiddenH) >= s.offsetY;
}
