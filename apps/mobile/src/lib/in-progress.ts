import * as React from 'react';

/**
 * Things the person is in the middle of (an open sheet or dialog, a form, files picked but not
 * sent). A prompt nobody asked for waits until there are none ("Update ready", KD-67): it must not
 * cover them, and restarting the app would lose them. Sheets, alerts, `FormScreen` and
 * `useBackHandler` register themselves; a screen that keeps typed or picked things only in memory
 * calls `useInProgress`.
 */
let count = 0;

/**
 * One thing often follows another: a menu closes, then the recorder it opened comes. Only after this
 * long without any is the person really done.
 */
export const QUIET_MS = 1000;
let settling: ReturnType<typeof setTimeout> | null = null;
const waiting = new Set<() => void>();

function settle(): void {
  settling = null;
  const run = [...waiting];
  waiting.clear();
  for (const fn of run) fn();
}

/** Marks something as in progress; returns the (idempotent) end. */
export function beginInProgress(): () => void {
  count += 1;
  if (settling) clearTimeout(settling);
  settling = null;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    count -= 1;
    if (count === 0) settling = setTimeout(settle, QUIET_MS);
  };
}

/** In progress while `active` and mounted. */
export function useInProgress(active: boolean): void {
  React.useEffect(() => (active ? beginInProgress() : undefined), [active]);
}

export function isInProgress(): boolean {
  return count > 0;
}

/** Runs `fn` now, or once the person is done with what is in progress. Returns how to cancel it. */
export function whenNothingInProgress(fn: () => void): () => void {
  if (count === 0 && !settling) {
    fn();
    return () => undefined;
  }
  waiting.add(fn);
  return () => void waiting.delete(fn);
}
