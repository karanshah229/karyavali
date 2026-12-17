/**
 * First-time setup rules (ux-spec O6, KD-1): which slide comes next. The language slide is for a new
 * sign-up, once per person on this device. The permission slides belong to the device: whoever signs
 * in first answers them, once, and only while the system has not asked yet.
 */
export type SetupStep = 'language' | 'contacts' | 'notifications';

export type SetupMemory = {
  /** personId who still has to pick a language (set when they finish O5 Your profile). */
  pendingFor: string | null;
  /** personIds who have passed the language slide on this device. */
  seen: string[];
  /** Permission slides this device is done with: answered, or nothing left to ask. */
  contacts: boolean;
  notifications: boolean;
};

export const EMPTY_SETUP: SetupMemory = {
  pendingFor: null,
  seen: [],
  contacts: false,
  notifications: false,
};

/** O5 Done for a new account: the language slide comes next, unless they already had it here. */
export function afterSignUp(memory: SetupMemory, pid: string): SetupMemory {
  if (memory.seen.includes(pid)) return memory;
  return { ...memory, pendingFor: pid };
}

/** The slide to show now, or null when the app can open. */
export function nextStep(memory: SetupMemory, pid: string | null | undefined): SetupStep | null {
  if (!pid) return null;
  if (memory.pendingFor === pid && !memory.seen.includes(pid)) return 'language';
  if (!memory.contacts) return 'contacts';
  if (!memory.notifications) return 'notifications';
  return null;
}

/** A slide was answered, whatever the answer: it never comes back on its own. */
export function afterStep(memory: SetupMemory, step: SetupStep, pid: string): SetupMemory {
  if (step !== 'language') return { ...memory, [step]: true };
  return {
    ...memory,
    pendingFor: memory.pendingFor === pid ? null : memory.pendingFor,
    seen: memory.seen.includes(pid) ? memory.seen : [...memory.seen, pid],
  };
}
