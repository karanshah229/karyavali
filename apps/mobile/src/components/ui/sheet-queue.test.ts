import {
  beginSheetClose,
  CLOSE_ANIMATION_MS,
  CLOSE_FALLBACK_MS,
  endSheetCloseAfterCommit,
  isSheetClosing,
  resetSheetQueue,
  runAfterSheetsClose,
  SETTLE_MS,
} from './sheet-queue';

describe('runAfterSheetsClose', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetSheetQueue();
  });
  afterEach(() => jest.useRealTimers());

  it('runs after a short settle when no sheet is closing', () => {
    const fn = jest.fn();
    runAfterSheetsClose(fn);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('waits for the closing sheet to report onDismiss', () => {
    const end = beginSheetClose();
    const fn = jest.fn();
    runAfterSheetsClose(fn);
    jest.advanceTimersByTime(SETTLE_MS * 4);
    expect(fn).not.toHaveBeenCalled();
    expect(isSheetClosing()).toBe(true);
    end();
    end(); // idempotent
    jest.advanceTimersByTime(SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(isSheetClosing()).toBe(false);
  });

  it('falls back to a timeout when onDismiss never comes (Android)', () => {
    beginSheetClose();
    const fn = jest.fn();
    runAfterSheetsClose(fn);
    jest.advanceTimersByTime(CLOSE_FALLBACK_MS - 1);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1 + SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('counts a sheet that starts closing during the settle window (menu → dialog)', () => {
    const fn = jest.fn();
    // The menu item is tapped: the action is queued first, the sheet's close starts a moment later.
    runAfterSheetsClose(fn);
    const end = beginSheetClose();
    jest.advanceTimersByTime(SETTLE_MS * 2);
    expect(fn).not.toHaveBeenCalled();
    end();
    jest.advanceTimersByTime(SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('waits for every closing sheet and keeps call order', () => {
    const order: string[] = [];
    const a = beginSheetClose();
    const b = beginSheetClose();
    runAfterSheetsClose(() => order.push('first'));
    runAfterSheetsClose(() => order.push('second'));
    a();
    jest.advanceTimersByTime(SETTLE_MS);
    expect(order).toEqual([]);
    b();
    jest.advanceTimersByTime(SETTLE_MS);
    expect(order).toEqual(['first', 'second']);
  });

  it('Android: counts the slide-out from when the hidden sheet is committed, not from the tap', () => {
    const end = beginSheetClose();
    const fn = jest.fn();
    runAfterSheetsClose(fn); // archive project / delete comment queued from the menu
    // The screen behind re-renders slowly: the hidden state commits 600 ms after the tap.
    jest.advanceTimersByTime(600);
    expect(fn).not.toHaveBeenCalled();
    endSheetCloseAfterCommit(end);
    jest.advanceTimersByTime(CLOSE_ANIMATION_MS - 1);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1 + SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('ends at once when the closing sheet re-opens or unmounts', () => {
    const cancel = endSheetCloseAfterCommit(beginSheetClose());
    const fn = jest.fn();
    runAfterSheetsClose(fn);
    cancel();
    jest.advanceTimersByTime(SETTLE_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
