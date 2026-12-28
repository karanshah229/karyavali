/**
 * Pure people/contacts logic (M0): normalising address-book numbers, building one entry per
 * number, display names (L2) and grouping into "On Karyavali" / "Not on Karyavali yet".
 * No React, no native modules: unit-tested directly.
 */
import { maskPhone, normalizePhone, type PersonState } from '@karyavali/shared';

/** A device contact as read from expo-contacts (only what we use). */
export type DeviceContact = {
  id: string;
  name: string | null;
  phones: { number?: string | null; digits?: string | null; label?: string | null }[];
};

/** people/{pid}/contacts/{id} with its document id. */
export type ManualContactEntry = {
  id: string;
  name: string;
  phoneE164: string;
  numberLabel?: string | null;
};

/** One person row: one per E.164 number (contacts with several numbers get several rows). */
export type PersonEntry = {
  /** E.164; also the list key. */
  phoneE164: string;
  /** Name from the address book or a manual contact. Stays on the phone. */
  localName: string | null;
  /** "Mobile", "Work"… shown only when the contact has several numbers. */
  numberLabel: string | null;
  source: 'device' | 'manual';
  /** Device contact id or manual contact id. */
  sourceId: string;
};

/** Match info for a number (from matchContacts). */
export type MatchInfo = {
  personId: string;
  state: PersonState;
  displayName: string | null;
  avatarUrl: string | null;
};

export type PersonRow = PersonEntry & {
  displayName: string;
  match: MatchInfo | null;
  /** Active account. Dormant people and unmatched numbers are "Not on Karyavali yet". */
  onKaryavali: boolean;
  avatarUrl: string | null;
};

const LABELS: Record<string, string> = {
  mobile: 'Mobile',
  cell: 'Mobile',
  iphone: 'iPhone',
  home: 'Home',
  work: 'Work',
  main: 'Main',
  other: 'Other',
  pager: 'Pager',
  fax: 'Fax',
  homefax: 'Home fax',
  workfax: 'Work fax',
  workmobile: 'Work mobile',
};

/** "_$!<Mobile>!$_" (iOS), "mobile", "Work Mobile" → "Mobile", "Work mobile". */
export function prettyLabel(label: string | null | undefined): string | null {
  if (!label) return null;
  const cleaned = label.replace(/^_\$!<|>!\$_$/g, '').trim();
  if (!cleaned) return null;
  const known = LABELS[cleaned.toLowerCase().replace(/[\s_-]+/g, '')];
  if (known) return known;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Address-book number to E.164 with the SIM / network country's calling code (else +91) as default; null if unusable. */
export function normaliseContactNumber(
  phone: DeviceContact['phones'][number],
  defaultCallingCode: string,
): string | null {
  const raw = phone.number ?? phone.digits ?? '';
  return normalizePhone(raw, defaultCallingCode);
}

/**
 * One entry per distinct E.164 number. Device contacts come first; a manual contact with a number
 * already in the address book is skipped (the address-book name wins). Numbers that cannot be
 * normalised, and the user's own number, are dropped.
 */
export function buildEntries(
  device: DeviceContact[],
  manual: ManualContactEntry[],
  defaultCallingCode: string,
  ownE164: string | null,
): PersonEntry[] {
  const seen = new Set<string>(ownE164 ? [ownE164] : []);
  const out: PersonEntry[] = [];
  for (const contact of device) {
    const numbers: { e164: string; label: string | null }[] = [];
    for (const phone of contact.phones) {
      const e164 = normaliseContactNumber(phone, defaultCallingCode);
      if (!e164 || numbers.some((n) => n.e164 === e164)) continue;
      numbers.push({ e164, label: prettyLabel(phone.label) });
    }
    const multi = numbers.length > 1;
    for (const { e164, label } of numbers) {
      if (seen.has(e164)) continue;
      seen.add(e164);
      out.push({
        phoneE164: e164,
        localName: contact.name?.trim() || null,
        numberLabel: multi ? label : null,
        source: 'device',
        sourceId: contact.id,
      });
    }
  }
  for (const contact of manual) {
    if (seen.has(contact.phoneE164)) continue;
    seen.add(contact.phoneE164);
    out.push({
      phoneE164: contact.phoneE164,
      localName: contact.name.trim() || null,
      numberLabel: null,
      source: 'manual',
      sourceId: contact.id,
    });
  }
  return out;
}

/** L2 display name: local contact name, else profile name, else masked number. */
export function resolveDisplayName(
  localName: string | null | undefined,
  profileName: string | null | undefined,
  phoneE164: string,
): string {
  return localName?.trim() || profileName?.trim() || maskPhone(phoneE164) || phoneE164;
}

/** The same address book as before: then nothing that was worked out from it has to change. */
export function sameContacts(a: readonly DeviceContact[], b: readonly DeviceContact[]): boolean {
  return (
    a.length === b.length &&
    a.every((contact, i) => {
      const other = b[i] as DeviceContact;
      return (
        contact.id === other.id &&
        contact.name === other.name &&
        contact.phones.length === other.phones.length &&
        contact.phones.every((phone, j) => {
          const p = other.phones[j];
          return (
            phone.number === p?.number && phone.digits === p?.digits && phone.label === p?.label
          );
        })
      );
    })
  );
}

/** The same answer from the server for a number (null: nobody). */
export function sameMatch(a: MatchInfo | null, b: MatchInfo | null): boolean {
  return (
    a?.personId === b?.personId &&
    a?.state === b?.state &&
    a?.displayName === b?.displayName &&
    a?.avatarUrl === b?.avatarUrl
  );
}

/** The same people behind the same numbers. */
export function sameMatches(
  a: Readonly<Record<string, MatchInfo>>,
  b: Readonly<Record<string, MatchInfo>>,
): boolean {
  const phones = Object.keys(a);
  return (
    phones.length === Object.keys(b).length &&
    phones.every((phone) => sameMatch(a[phone] ?? null, b[phone] ?? null))
  );
}

export function toRows(entries: PersonEntry[], matches: Record<string, MatchInfo>): PersonRow[] {
  return entries.map((entry) => {
    const match = matches[entry.phoneE164] ?? null;
    return {
      ...entry,
      match,
      displayName: resolveDisplayName(entry.localName, match?.displayName, entry.phoneE164),
      onKaryavali: match?.state === 'active',
      avatarUrl: match?.avatarUrl ?? null,
    };
  });
}

/**
 * The match cache with a number the server just resolved (ensureDormantPerson), so the contact
 * maps to its personId at once: the directory then shows the contact's name and number (and the
 * invite banner) instead of the masked number, without waiting for the next matchContacts run.
 * An existing entry for the same person is kept (it may carry a profile name or avatar).
 */
export function withResolvedMatch(
  matches: Readonly<Record<string, MatchInfo>>,
  phoneE164: string,
  personId: string,
  state: PersonState,
): Record<string, MatchInfo> {
  const existing = matches[phoneE164];
  if (existing?.personId === personId && existing.state === state) return { ...matches };
  return {
    ...matches,
    [phoneE164]: {
      personId,
      state,
      displayName: existing?.personId === personId ? existing.displayName : null,
      avatarUrl: existing?.personId === personId ? existing.avatarUrl : null,
    },
  };
}

const foldedNames = new WeakMap<PersonRow, string>();

/** The row's name as the search compares it, worked out once per row (KD-97). */
function foldedName(row: PersonRow): string {
  let name = foldedNames.get(row);
  if (name === undefined) {
    name = fold(row.displayName);
    foldedNames.set(row, name);
  }
  return name;
}

/** Case- and accent-insensitive match on name or number digits. Keeps the order. */
export function filterRows(rows: PersonRow[], query: string): PersonRow[] {
  const q = fold(query.trim());
  if (!q) return rows;
  const digits = q.replace(/\D/g, '');
  return rows.filter(
    (r) => foldedName(r).includes(q) || (digits.length >= 3 && r.phoneE164.includes(digits)),
  );
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const sortedRows = new WeakMap<readonly PersonRow[], PersonRow[]>();

/**
 * Sorted by name, once per list (KD-97): sort the whole list, then search in it, never the other
 * way round, so typing and ticking compare no names. One collator for the whole sort gives the
 * order of `localeCompare` without setting up the language again for every pair.
 */
export function sortByName(rows: readonly PersonRow[]): PersonRow[] {
  let sorted = sortedRows.get(rows);
  if (!sorted) {
    const { compare } = new Intl.Collator(undefined, { sensitivity: 'base' });
    sorted = [...rows].sort((a, b) => compare(a.displayName, b.displayName));
    sortedRows.set(rows, sorted);
  }
  return sorted;
}

/** Splits rows into the two P3 sections. The rows come sorted (`sortByName`). */
export function groupRows(sorted: PersonRow[]): { on: PersonRow[]; notOn: PersonRow[] } {
  return { on: sorted.filter((r) => r.onKaryavali), notOn: sorted.filter((r) => !r.onKaryavali) };
}

/** Splits into chunks of at most `size`. */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Batches of numbers sent to the server at the same time. */
const MATCH_AT_ONCE = 3;

/**
 * Matches numbers in batches (the server caps one call), a few at a time so 2,000 contacts don't
 * wait for one after the other. Matches from successful batches are kept even if another batch
 * fails, and the first error is reported.
 */
export async function matchInBatches(
  phones: string[],
  call: (batch: string[]) => Promise<(MatchInfo & { phoneE164: string })[]>,
  batchSize: number,
): Promise<{ matches: Record<string, MatchInfo>; checked: string[]; error: unknown }> {
  const unique = [...new Set(phones)];
  const matches: Record<string, MatchInfo> = {};
  const checked: string[] = [];
  let error: unknown = null;
  for (const group of chunk(chunk(unique, batchSize), MATCH_AT_ONCE)) {
    const results = await Promise.allSettled(group.map(async (batch) => call(batch)));
    results.forEach((result, i) => {
      if (result.status === 'rejected') {
        error ??= result.reason;
        return;
      }
      for (const m of result.value) {
        matches[m.phoneE164] = {
          personId: m.personId,
          state: m.state,
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
        };
      }
      checked.push(...(group[i] as string[]));
    });
  }
  return { matches, checked, error };
}
