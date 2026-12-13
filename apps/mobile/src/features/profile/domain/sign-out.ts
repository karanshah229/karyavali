import { plural, S } from '@/i18n';

/** Message when sign-out must wait, or null when it can go ahead (ux-spec P1, F8). */
export function signOutBlocker(online: boolean, pending: number): string | null {
  if (pending > 0) {
    return plural(pending, {
      one: S.profile.signOutPendingOne,
      other: S.profile.signOutPending,
    });
  }
  if (!online) return S.profile.signOutOffline;
  return null;
}
