import { addressBook, matchesFor } from '@/test/address-book';

import { filterRows, groupRows, sameContacts, sameMatches, sortByName, toRows } from './people';
import { sharedEntries, sharedRows } from './shared-rows';

import type { MatchInfo, PersonRow } from './people';

const book = addressBook(300);
const matchesOf = (phones: string[]): Record<string, MatchInfo> =>
  Object.fromEntries(matchesFor(phones).map(({ phoneE164, ...match }) => [phoneE164, match]));

describe('one people list for everyone who shows people (KD-97)', () => {
  const entries = sharedEntries(book, [], '91', null);
  const matches = matchesOf(entries.map((e) => e.phoneE164));

  it('is the same list until something changes', () => {
    const manual = [{ id: 'm', name: 'Zed', phoneE164: '+911000500000' }];
    const none: [] = [];
    const first = sharedEntries(book, none, '91', null);
    expect(sharedEntries(book, none, '91', null)).toBe(first);
    expect(sharedEntries(book, manual, '91', null)).toHaveLength(first.length + 1);
    expect(sharedEntries(book, none, '91', first[0]?.phoneE164 ?? '')).toHaveLength(
      first.length - 1,
    );
    expect(sharedEntries(book, none, '44', null)).not.toEqual(first);
    expect(sharedRows(entries, matches)).toBe(sharedRows(entries, matches));
    expect(sharedRows(entries, matches)).toEqual(toRows(entries, matches));
  });

  it('after a check, only the people with a new answer are new rows', () => {
    const before = sharedRows(entries, matches);
    const joined = before.findIndex((r) => r.match?.state === 'dormant');
    const phone = before[joined]?.phoneE164 ?? '';
    const next = {
      ...matches,
      [phone]: { ...(matches[phone] as MatchInfo), state: 'active' as const },
    };
    const after = sharedRows(entries, next);
    expect(after.flatMap((r, i) => (r === before[i] ? [] : [i]))).toEqual([joined]);
    expect(after).toEqual(toRows(entries, next));
  });

  it('a re-read address book or a repeated check counts as unchanged only when it is', () => {
    const copy = addressBook(300);
    expect(sameContacts(book, copy)).toBe(true);
    expect(sameContacts(book, copy.slice(1))).toBe(false);
    const renamed = copy.map((c, i) => (i === 7 ? { ...c, name: 'New name' } : c));
    expect(sameContacts(book, renamed)).toBe(false);
    const moved = copy.map((c, i) =>
      i === 7 ? { ...c, phones: [{ number: '+911000099999', label: 'mobile' }] } : c,
    );
    expect(sameContacts(book, moved)).toBe(false);

    const again = Object.fromEntries(Object.entries(matches).map(([k, m]) => [k, { ...m }]));
    expect(sameMatches(matches, again)).toBe(true);
    const phone = Object.keys(matches)[0] as string;
    expect(sameMatches(matches, { ...again, [phone]: { ...again[phone], avatarUrl: 'a' } as MatchInfo })).toBe(false); // prettier-ignore
    delete again[phone];
    expect(sameMatches(matches, again)).toBe(false);
    expect(sameMatches(again, matches)).toBe(false);
  });

  // How the lists were made before: search first, then sort what was found.
  const searchThenSort = (rows: PersonRow[], query: string) =>
    [...filterRows(rows, query)].sort((a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }),
    );

  it.each(['', 'a', 'ASHA', 'elo', 'muñ', 'zoe', 'शर्मा', 'दी', '00100', '7700', 'nobody'])(
    'finds the same people in the same order for "%s"',
    (query) => {
      const rows = sharedRows(entries, matches);
      const found = filterRows(sortByName(rows), query);
      expect(found).toEqual(searchThenSort(rows, query));
      const { on, notOn } = groupRows(found);
      expect(on.every((r) => r.onKaryavali) && notOn.every((r) => !r.onKaryavali)).toBe(true);
      expect(on.length + notOn.length).toBe(found.length);
    },
  );
});
