import { COLLAPSE_AT, EXPAND_AT, nextCalendarShrunk } from './calendar-collapse';

const long = { contentH: 2000, viewportH: 400, hiddenH: 250 };

describe('nextCalendarShrunk (J15, F-5g)', () => {
  it('stays expanded near the top', () => {
    expect(nextCalendarShrunk(false, { ...long, offsetY: 0 })).toBe(false);
    expect(nextCalendarShrunk(false, { ...long, offsetY: COLLAPSE_AT })).toBe(false);
  });

  it('collapses on scroll down when the agenda is long enough', () => {
    expect(nextCalendarShrunk(false, { ...long, offsetY: COLLAPSE_AT + 1 })).toBe(true);
  });

  it('expands again when scrolled back to the top', () => {
    const viewportH = long.viewportH + long.hiddenH;
    expect(nextCalendarShrunk(true, { ...long, viewportH, offsetY: 120 })).toBe(true);
    expect(nextCalendarShrunk(true, { ...long, viewportH, offsetY: EXPAND_AT + 1 })).toBe(true);
    expect(nextCalendarShrunk(true, { ...long, viewportH, offsetY: EXPAND_AT })).toBe(false);
    expect(nextCalendarShrunk(true, { ...long, viewportH, offsetY: 0 })).toBe(false);
  });

  it('expands on a pull past the top (negative offset)', () => {
    expect(nextCalendarShrunk(true, { ...long, offsetY: -30 })).toBe(false);
  });

  it('keeps the hysteresis gap between expand and collapse', () => {
    expect(nextCalendarShrunk(true, { ...long, offsetY: 12 })).toBe(true);
    expect(nextCalendarShrunk(false, { ...long, offsetY: 12 })).toBe(false);
  });

  it('does not collapse when the taller agenda could not scroll back (the old stuck case)', () => {
    // 700 of content: scrollable in a 400 viewport, but not once the grid frees 250 more.
    const short = { contentH: 700, viewportH: 400, hiddenH: 250 };
    expect(nextCalendarShrunk(false, { ...short, offsetY: 60 })).toBe(false);
    // Just enough room left to keep the offset: collapses.
    expect(nextCalendarShrunk(false, { ...short, contentH: 710, offsetY: 60 })).toBe(true);
  });

  it('expands when the agenda can no longer scroll (content shrank)', () => {
    expect(
      nextCalendarShrunk(true, { contentH: 500, viewportH: 650, hiddenH: 250, offsetY: 40 }),
    ).toBe(false);
  });

  it('never collapses when nothing would hide (one-week grid)', () => {
    expect(nextCalendarShrunk(false, { ...long, hiddenH: 0, offsetY: 300 })).toBe(false);
  });

  it('waits until the finger is off the agenda', () => {
    const down = { offsetY: 300, contentH: 5000, viewportH: 600, hiddenH: 400 };
    expect(nextCalendarShrunk(false, { ...down, dragging: true })).toBe(false);
    expect(nextCalendarShrunk(false, { ...down, dragging: false })).toBe(true);
    expect(nextCalendarShrunk(true, { ...down, offsetY: 0, dragging: true })).toBe(true);
    expect(nextCalendarShrunk(true, { ...down, offsetY: 0, dragging: false })).toBe(false);
  });
});
