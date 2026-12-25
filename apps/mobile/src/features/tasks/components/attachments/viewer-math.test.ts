import {
  canPage,
  clampScale,
  fittedSize,
  MAX_ZOOM,
  neighbours,
  nextIndex,
  shouldClose,
  slideIndex,
  slideKind,
  swipeDirection,
  viewerCaptionDate,
} from './viewer-math';

describe('viewer gestures', () => {
  it('zooms between 1× and 4× at rest, with a little overshoot while pinching', () => {
    expect(clampScale(10, false)).toBe(MAX_ZOOM);
    expect(clampScale(0.2, false)).toBe(1);
    expect(clampScale(10, true)).toBeCloseTo(4.6);
    expect(clampScale(0.5, true)).toBeCloseTo(1 / 1.15);
    expect(clampScale(Number.NaN, false)).toBe(1);
  });

  it('closes on a long or fast swipe down', () => {
    expect(shouldClose(200, 0)).toBe(true);
    expect(shouldClose(60, 1200)).toBe(true);
    expect(shouldClose(60, 100)).toBe(false);
    expect(shouldClose(-300, -2000)).toBe(false);
  });

  it('pages on mostly horizontal swipes', () => {
    expect(swipeDirection(-120, 0, 10)).toBe(1);
    expect(swipeDirection(120, 0, 10)).toBe(-1);
    expect(swipeDirection(-20, -900, 5)).toBe(1);
    expect(swipeDirection(-100, 0, 300)).toBe(0);
    expect(swipeDirection(30, 100, 0)).toBe(0);
  });

  it('clamps paging at both ends', () => {
    expect(nextIndex(0, -1, 3)).toBe(0);
    expect(nextIndex(2, 1, 3)).toBe(2);
    expect(nextIndex(1, 1, 3)).toBe(2);
    expect(nextIndex(0, 1, 0)).toBe(0);
  });

  it('disables the arrow at each end, and both with one attachment (KD-33)', () => {
    expect(canPage(0, -1, 3)).toBe(false);
    expect(canPage(0, 1, 3)).toBe(true);
    expect(canPage(1, -1, 3)).toBe(true);
    expect(canPage(2, 1, 3)).toBe(false);
    expect(canPage(0, 1, 1)).toBe(false);
    expect(canPage(0, -1, 1)).toBe(false);
    expect(canPage(0, 1, 0)).toBe(false);
  });

  it('shows photos full size, PDFs as PDFs and every other type as a file card (KD-33)', () => {
    expect(slideKind({ mime: 'image/jpeg', thumbPath: 't' })).toBe('image');
    expect(slideKind({ mime: 'image/png', thumbPath: 't' })).toBe('image');
    expect(slideKind({ mime: 'image/heic', thumbPath: null })).toBe('file');
    expect(slideKind({ mime: 'application/pdf', thumbPath: null })).toBe('pdf');
    expect(slideKind({ mime: 'text/plain', thumbPath: null })).toBe('file');
    expect(slideKind({ mime: 'application/zip', thumbPath: null })).toBe('file');
  });

  it('keeps the place when the open attachment is deleted, and closes after the last', () => {
    const ids = ['a', 'b', 'c'];
    expect(slideIndex(ids, { id: 'b', index: 1 })).toBe(1);
    // Moved in the list (an earlier one deleted): follows the attachment.
    expect(slideIndex(['b', 'c'], { id: 'b', index: 1 })).toBe(0);
    // Deleted while open: the next one takes its place.
    expect(slideIndex(['a', 'c'], { id: 'b', index: 1 })).toBe(1);
    // The last one deleted: the one before it.
    expect(slideIndex(['a', 'b'], { id: 'c', index: 2 })).toBe(1);
    expect(slideIndex([], { id: 'a', index: 0 })).toBe(-1);
  });

  it('knows the size of a photo on screen from its stored size (KD-55)', () => {
    const screen = { width: 400, height: 800 };
    expect(fittedSize({ width: 2000, height: 1000 }, screen)).toEqual({ width: 400, height: 200 });
    expect(fittedSize({ width: 500, height: 2000 }, screen)).toEqual({ width: 200, height: 800 });
    // Smaller than the screen: fills it too, as "fit to screen" always has.
    expect(fittedSize({ width: 100, height: 100 }, screen)).toEqual({ width: 400, height: 400 });
    expect(fittedSize({ width: null, height: null }, screen)).toBeNull();
    expect(fittedSize({ width: 0, height: 10 }, screen)).toBeNull();
  });

  it('lists the slides next to the open one, the next one first (KD-55)', () => {
    expect(neighbours(['a', 'b', 'c'], 1)).toEqual(['c', 'a']);
    expect(neighbours(['a', 'b', 'c'], 0)).toEqual(['b']);
    expect(neighbours(['a', 'b', 'c'], 2)).toEqual(['b']);
    expect(neighbours(['a'], 0)).toEqual([]);
    expect(neighbours([], -1)).toEqual([]);
  });

  it('writes the caption date', () => {
    const now = new Date(2026, 11, 5).getTime();
    expect(viewerCaptionDate(new Date(2026, 11, 3).getTime(), now)).toBe('3 Dec');
    expect(viewerCaptionDate(new Date(2025, 0, 9).getTime(), now)).toBe('9 Jan 2025');
    expect(viewerCaptionDate(null, now)).toBe('');
  });
});
