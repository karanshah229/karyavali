/**
 * Sheet → dialog / sheet hand-off.
 *
 * Android drops a Modal (or a dialog drawn under it) that is shown while another sheet Modal is
 * still running its close animation, so "⋯ → Archive project" or "Edit status → Delete status…"
 * sometimes closed the sheet and showed nothing. Every follow-up opened from a sheet therefore runs
 * through `runAfterSheetsClose`: it waits until no sheet is closing (the Modal's `onDismiss`, or a
 * fallback timeout when the platform does not report it), then runs.
 */

/** Longest a sheet is considered "closing" when the platform never reports onDismiss. */
export const CLOSE_FALLBACK_MS = 450;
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
