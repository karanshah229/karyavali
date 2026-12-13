/**
 * Show-once rules for the O6 intro (D18): only a new sign-up sees it, once per person on this
 * phone; people who already had a profile (an app update, a new phone) never get it on their own.
 * Settings → "Replay intro" opens it on request, outside these rules.
 */
export type IntroMemory = {
  /** personId whose intro is still to be shown (set when they finish O5 Your profile). */
  pendingFor: string | null;
  /** personIds who have finished or skipped it on this phone. */
  seen: string[];
};

export const EMPTY_INTRO: IntroMemory = { pendingFor: null, seen: [] };

/** O5 Done for a new account: show the intro next, unless this person already saw it here. */
export function afterSignUp(memory: IntroMemory, pid: string): IntroMemory {
  if (memory.seen.includes(pid)) return memory;
  return { ...memory, pendingFor: pid };
}

/** True while the signed-in person still has the first-run intro to see. */
export function shouldShowIntro(memory: IntroMemory, pid: string | null | undefined): boolean {
  return !!pid && memory.pendingFor === pid && !memory.seen.includes(pid);
}

/** "Get started", "Skip" or Back on the first card: never shown again on its own. */
export function afterFinish(memory: IntroMemory, pid: string | null | undefined): IntroMemory {
  if (!pid) return memory;
  const seen = memory.seen.includes(pid) ? memory.seen : [...memory.seen, pid];
  return { pendingFor: memory.pendingFor === pid ? null : memory.pendingFor, seen };
}
