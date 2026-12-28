import type { MatchCandidate } from '@karyavali/shared';

import type { PersonRow } from '@/features/contacts/domain/people';

/**
 * Who a name in the file can be (step 5): each person with the names they go by, their own
 * (`namesOf`) first, then those in the viewer's contacts.
 */
export function personCandidates(
  personIds: readonly string[],
  contacts: readonly PersonRow[],
  namesOf: (personId: string) => readonly string[],
): MatchCandidate[] {
  const contactNames = new Map<string, string[]>();
  for (const { match, localName } of contacts) {
    if (!match || !localName) continue;
    const names = contactNames.get(match.personId);
    if (names) names.push(localName);
    else contactNames.set(match.personId, [localName]);
  }
  return personIds.map((personId) => ({
    personId,
    names: [...namesOf(personId), ...(contactNames.get(personId) ?? [])].filter(Boolean),
  }));
}
