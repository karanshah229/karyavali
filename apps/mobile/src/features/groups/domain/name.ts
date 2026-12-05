import { GROUP_LIMITS } from '@karyavali/shared';

/** P10 name field rule: an empty name restores the old one with "A group needs a name." */
export function nameOnBlur(
  draft: string,
  current: string,
): { save: string | null; restore: boolean } {
  const t = draft.trim();
  if (!t) return { save: null, restore: true };
  return { save: t !== current ? t.slice(0, GROUP_LIMITS.name) : null, restore: false };
}
