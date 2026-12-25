import * as React from 'react';

/**
 * Things the person is in the middle of (an open sheet or dialog, a form, files picked but not
 * sent). A prompt nobody asked for waits until there are none ("Update ready", KD-67): it must not
 * cover them, and restarting the app would lose them. Sheets, alerts, `FormScreen` and
 * `useBackHandler` register themselves; a screen that keeps typed or picked things only in memory
 * calls `useInProgress`.
 */
let count = 0;

/** Marks something as in progress; returns the (idempotent) end. */
export function beginInProgress(): () => void {
  count += 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    count -= 1;
  };
}

/** In progress while `active` and mounted. */
export function useInProgress(active: boolean): void {
  React.useEffect(() => (active ? beginInProgress() : undefined), [active]);
}

export function isInProgress(): boolean {
  return count > 0;
}
