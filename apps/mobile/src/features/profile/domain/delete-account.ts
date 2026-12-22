/**
 * P17 Delete account (KD-36): pure helpers for the screen and its confirmation.
 */
export type DeleteErrorKind = 'offline' | 'partial' | 'failed';

/** Callable error → what the screen says. */
export function deleteErrorKind(error: unknown): DeleteErrorKind {
  const e = error as { code?: unknown; details?: { code?: unknown } | null } | null;
  const code = typeof e?.code === 'string' ? e.code.replace(/^functions\//, '') : '';
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'offline';
  if (e?.details?.code === 'partial') return 'partial';
  return 'failed';
}

/**
 * Whether the typed text is the confirmation word: surrounding spaces and letter case are
 * ignored (a phone keyboard may start with a capital or add a space), Unicode-normalised.
 */
export function isDeleteConfirmed(typed: string, word: string): boolean {
  const norm = (s: string) => s.normalize('NFC').trim().toLocaleUpperCase();
  return word.length > 0 && norm(typed) === norm(word);
}
