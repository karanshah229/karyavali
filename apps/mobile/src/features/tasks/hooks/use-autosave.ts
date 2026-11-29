import * as React from 'react';

/** Typing pause after which text fields save (ux-spec §14.5). */
export const AUTOSAVE_DELAY_MS = 1000;

/**
 * Autosave for typed text (title, notes): saves after a pause in typing, and at once on `flush`
 * (blur, Done, leaving the screen). Saves only when the value differs from the last saved one, so
 * each real change is one write = one History entry.
 */
export function useAutosave(
  saved: string,
  save: (value: string) => void,
  delayMs = AUTOSAVE_DELAY_MS,
): { change(value: string): void; flush(): void; cancel(): void } {
  const pending = React.useRef<string | null>(null);
  const lastSaved = React.useRef(saved);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = React.useRef(save);
  React.useLayoutEffect(() => {
    saveRef.current = save;
  });

  // A server or other-device update moves the baseline (unless we have unsaved typing).
  React.useEffect(() => {
    if (pending.current === null) lastSaved.current = saved;
  }, [saved]);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const flush = React.useCallback(() => {
    clear();
    const value = pending.current;
    pending.current = null;
    if (value !== null && value !== lastSaved.current) {
      lastSaved.current = value;
      saveRef.current(value);
    }
  }, []);

  const change = React.useCallback(
    (value: string) => {
      pending.current = value;
      clear();
      timer.current = setTimeout(flush, delayMs);
    },
    [delayMs, flush],
  );

  const cancel = React.useCallback(() => {
    clear();
    pending.current = null;
  }, []);

  // Leaving the screen saves what was typed.
  React.useEffect(() => flush, [flush]);

  return { change, flush, cancel };
}
