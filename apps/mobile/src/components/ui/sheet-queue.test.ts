import {
  beginSheetClose,
  CLOSE_FALLBACK_MS,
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
});
