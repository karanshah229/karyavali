import { ANCHOR_MARGIN, keyboardLift } from './dock-lift';

// A 800 pt tall window: the scroll view from 100 to 700, the composer from 700 to 780.
const view = { y: 100, height: 600 };
const dock = { y: 700, height: 80 };

describe('keyboardLift (KD-38)', () => {
  it('lifts the content as far as the composer moves when nothing is being answered', () => {
    expect(keyboardLift({ lift: 300, view, dock, anchor: null })).toBe(300);
  });

  it('does nothing when the composer does not move', () => {
    expect(keyboardLift({ lift: 0, view, dock, anchor: null })).toBe(0);
  });

  it('keeps a comment high up in the thread where it is', () => {
    // The row ends at 300, well above the composer's new top (400).
    expect(keyboardLift({ lift: 300, view, dock, anchor: { y: 200, height: 100 } })).toBe(0);
  });

  it('moves a comment near the composer just above it', () => {
    // The row ends at 650; the composer's new top is 400.
    expect(keyboardLift({ lift: 300, view, dock, anchor: { y: 550, height: 100 } })).toBe(
      650 + ANCHOR_MARGIN - 400,
    );
  });

  it('never scrolls the top of a tall comment out of view', () => {
    const anchor = { y: 150, height: 500 };
    expect(keyboardLift({ lift: 300, view, dock, anchor })).toBe(150 - 100 - ANCHOR_MARGIN);
  });

  it('with the keyboard already open, scrolls only if the comment is under the composer', () => {
    expect(keyboardLift({ lift: 0, view, dock, anchor: { y: 300, height: 100 } })).toBe(0);
    expect(keyboardLift({ lift: 0, view, dock, anchor: { y: 650, height: 100 } })).toBe(
      750 + ANCHOR_MARGIN - 700,
    );
  });

  it('falls back to the full lift when a box could not be measured', () => {
    expect(keyboardLift({ lift: 300, view: null, dock, anchor: { y: 550, height: 100 } })).toBe(
      300,
    );
  });
});
