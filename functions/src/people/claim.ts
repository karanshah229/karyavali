import type { Person } from '@karyavali/shared';

/**
 * What sign-up should do with the person record found for a phoneKey.
 *
 * - none found: create a new active person.
 * - dormant: activate it (same personId, so memberships and assignments that
 *   point at it stay valid).
 * - active with this uid: nothing to change (retry of the same sign-up).
 * - active with another or no uid: the earlier Auth account was deleted and
 *   the number signed up again. OTP proved ownership of the number, so the
 *   record moves to the new uid.
 */
export type ClaimPlan =
  | { action: 'create' }
  | { action: 'activate'; personId: string }
  | { action: 'relink'; personId: string; previousUid: string | null }
  | { action: 'noop'; personId: string };

export function planClaim(
  existing: { personId: string; person: Pick<Person<unknown>, 'state' | 'authUid'> } | null,
  uid: string,
): ClaimPlan {
  if (!existing) return { action: 'create' };
  const { personId, person } = existing;
  if (person.state === 'dormant') return { action: 'activate', personId };
  if (person.authUid === uid) return { action: 'noop', personId };
  return { action: 'relink', personId, previousUid: person.authUid ?? null };
}
