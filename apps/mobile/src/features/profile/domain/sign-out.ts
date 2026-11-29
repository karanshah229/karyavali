import { fmt, S } from '@/i18n';

/** Message when sign-out must wait, or null when it can go ahead (ux-spec P1, F8). */
export function signOutBlocker(online: boolean, pending: number): string | null {
  if (pending > 0) {
    return pending === 1
      ? S.profile.signOutPendingOne
      : fmt(S.profile.signOutPending, { n: pending });
  }
  if (!online) return S.profile.signOutOffline;
  return null;
}
