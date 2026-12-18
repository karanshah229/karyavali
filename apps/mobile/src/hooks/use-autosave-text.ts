import * as React from 'react';

/** Typing pause after which an edited text field saves (D14 autosave, ux-spec §14.5). */
export const AUTOSAVE_MS = 800;

type Options = {
  /** The stored value. Shown until the user types; a later change moves the baseline. */
  saved: string;
  /** Writes a changed, valid value. Called at most once per real change. */
  save(value: string): void;
  /** False for a value that must never save (e.g. a too-long name). Empty is handled apart. */
  valid?(value: string): boolean;
  /** A required field: an emptied value never saves and goes back to `saved` on blur. */
  required?: boolean;
  delayMs?: number;
};

export type AutosaveText = {
  /** What the input shows. */
  value: string;
  onChangeText(value: string): void;
  /** Saves at once; an emptied required field goes back to the saved value instead. */
  onBlur(): void;
  /** Saves what is pending now (Done, sheet close). Same rules as onBlur. */
  flush(): void;
  /** The saved value an emptied field went back to (for a short message), else null. */
  reverted: string | null;
};

/**
 * D14: edits of an existing thing save by themselves. The value saves after a typing pause, at
 * once on blur, and when the screen or sheet closes. Nothing saves when the value is unchanged
 * (trimmed) or invalid. A required field that is emptied goes back to the saved value with a
 * message (F-5q). Used by Project settings, Edit profile, Edit status, tags, fields, groups and
 * templates.
 */
export function useAutosaveText({
  saved,
  save,
  valid,
  required = true,
  delayMs = AUTOSAVE_MS,
}: Options): AutosaveText {
  const [draft, setDraft] = React.useState<string | null>(null);
  const [reverted, setReverted] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = React.useRef<string | null>(null);
  const latest = React.useRef({ saved, save, valid, required });
  React.useLayoutEffect(() => {
    latest.current = { saved, save, valid, required };
  });

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  /** Writes the pending value if it is a real, valid change. Returns false for an empty required. */
  const commit = React.useCallback((): boolean => {
    clear();
    const value = pending.current;
    pending.current = null;
    if (value === null) return true;
    const { saved: base, save: write, valid: ok, required: req } = latest.current;
    const trimmed = value.trim();
    if (req && trimmed === '') return false;
    if (trimmed === base.trim()) return true;
    if (ok && !ok(value)) return true;
    write(value);
    return true;
  }, []);

  const flush = React.useCallback(() => {
    const emptied = pending.current !== null && !commit();
    if (emptied) {
      setDraft(null);
      setReverted(latest.current.saved);
    }
  }, [commit]);

  const onChangeText = React.useCallback(
    (value: string) => {
      setDraft(value);
      setReverted(null);
      pending.current = value;
      clear();
      timer.current = setTimeout(() => {
        // A pause never reverts an empty field (the user may still be typing): only blur does.
        if (latest.current.required && pending.current?.trim() === '') return;
        commit();
      }, delayMs);
    },
    [commit, delayMs],
  );

  // A server or other-device change shows through once nothing typed is waiting. The echo of the
  // user's own save does not: storage trims (and names collapse spaces), so taking it would drop a
  // trailing new line or space they just typed and are still typing after.
  React.useEffect(() => {
    if (pending.current !== null) return;
    setDraft((typed) => (typed !== null && sameText(typed, saved) ? typed : null));
  }, [saved]);

  // Leaving the screen or closing the sheet saves what was typed.
  React.useEffect(
    () => () => {
      commit();
    },
    [commit],
  );

  return { value: draft ?? saved, onChangeText, onBlur: flush, flush, reverted };
}

/** Equal once trimmed and with runs of spaces and new lines collapsed, as storage may store it. */
export function sameText(a: string, b: string): boolean {
  return a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
}
