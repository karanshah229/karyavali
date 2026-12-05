/**
 * Sheet → dialog / sheet hand-off.
 *
 * Android drops a Modal (or a dialog drawn under it) that is shown while another sheet Modal is
 * still running its close animation, so "⋯ → Archive project" or "Edit status → Delete status…"
 * sometimes closed the sheet and showed nothing. Every follow-up opened from a sheet therefore runs
 * through `runAfterSheetsClose`: it waits until no sheet is closing (the Modal's `onDismiss`, or
 * `endSheetCloseAfterCommit` when the platform does not report it), then runs.
 *
 * Android never reports onDismiss. The close used to end a fixed 450 ms after the tap, but when the
 * screen behind re-renders heavily on close (the board), the native Modal only starts sliding out
 * later, so the alert was still mounted under the closing Modal and sometimes never showed
 * (archive project, delete comment). The sheet now arms the end once its hidden state is committed:
 * the slide-out runs from there.
 */

/** Safety net: longest a sheet counts as closing if nothing ends it. */
export const CLOSE_FALLBACK_MS = 1500;
/** Modal slide-out (Android config_shortAnimTime 200 ms) plus slack for animator scale and frames. */
export const CLOSE_ANIMATION_MS = 400;
/** Small settle delay so a sheet that is about to close (state update pending) is counted. */
export const SETTLE_MS = 32;

let closing = 0;
let queue: (() => void)[] = [];
let settleTimer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (closing > 0) return;
  const run = queue;
  queue = [];
  for (const fn of run) fn();
}

function scheduleFlush() {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = null;
    flush();
  }, SETTLE_MS);
}

/**
 * Marks a sheet as closing. Returns the function that ends it (idempotent): call it from the
 * Modal's onDismiss; it is also called after CLOSE_FALLBACK_MS.
 */
export function beginSheetClose(): () => void {
  closing += 1;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    closing = Math.max(0, closing - 1);
    scheduleFlush();
  };
  const timer = setTimeout(end, CLOSE_FALLBACK_MS);
  return end;
}

/**
 * Ends a close CLOSE_ANIMATION_MS after the hidden sheet was committed (call it from an effect).
 * Returns a cancel that ends it at once (the sheet re-opened or unmounted).
 */
export function endSheetCloseAfterCommit(end: () => void): () => void {
  const timer = setTimeout(end, CLOSE_ANIMATION_MS);
  return () => {
    clearTimeout(timer);
    end();
  };
}

/** Runs `fn` once no sheet is closing (right away, after a short settle, when none is). */
export function runAfterSheetsClose(fn: () => void): void {
  queue.push(fn);
  scheduleFlush();
}

/** True while a sheet close animation is running (for tests and diagnostics). */
export function isSheetClosing(): boolean {
  return closing > 0;
}

/** Test helper. */
export function resetSheetQueue(): void {
  closing = 0;
  queue = [];
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = null;
}
