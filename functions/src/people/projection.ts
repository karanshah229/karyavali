import { maskPhone, type PeoplePublic, type Person } from '@karyavali/shared';

export type PublicFields = Omit<PeoplePublic, 'updatedAt'>;

/** The public projection of a private person record (no phone, no key, no uid). */
export function toPublicFields(
  person: Pick<Person<unknown>, 'state' | 'displayName' | 'avatarUrl' | 'phoneE164'>,
): PublicFields {
  return {
    state: person.state === 'active' ? 'active' : 'dormant',
    displayName:
      typeof person.displayName === 'string' && person.displayName.trim()
        ? person.displayName
        : null,
    avatarUrl: typeof person.avatarUrl === 'string' && person.avatarUrl ? person.avatarUrl : null,
    phoneMasked: maskPhone(person.phoneE164),
  };
}

/** True if the stored projection already matches (ignoring updatedAt). */
export function sameProjection(
  existing: Partial<PublicFields> | undefined,
  next: PublicFields,
): boolean {
  if (!existing) return false;
  return (
    existing.state === next.state &&
    (existing.displayName ?? null) === next.displayName &&
    (existing.avatarUrl ?? null) === next.avatarUrl &&
    existing.phoneMasked === next.phoneMasked
  );
}
