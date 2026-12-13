import {
  clampScale,
  MAX_ZOOM,
  nextIndex,
  shouldClose,
  swipeDirection,
  viewerCaptionDate,
} from './viewer-math';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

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

  it('writes the caption date', () => {
    const now = new Date(2026, 11, 5).getTime();
    expect(viewerCaptionDate(new Date(2026, 11, 3).getTime(), now)).toBe('3 Dec');
    expect(viewerCaptionDate(new Date(2025, 0, 9).getTime(), now)).toBe('9 Jan 2025');
    expect(viewerCaptionDate(null, now)).toBe('');
  });
});
