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

/** Case- and accent-insensitive match on name or number digits. */
export function filterRows(rows: PersonRow[], query: string): PersonRow[] {
  const q = fold(query.trim());
  if (!q) return rows;
  const digits = q.replace(/\D/g, '');
  return rows.filter(
    (r) => fold(r.displayName).includes(q) || (digits.length >= 3 && r.phoneE164.includes(digits)),
  );
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function sortByName(rows: PersonRow[]): PersonRow[] {
  return [...rows].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }),
  );
}

/** Splits rows into the two P3 sections, each sorted by name. */
export function groupRows(rows: PersonRow[]): { on: PersonRow[]; notOn: PersonRow[] } {
  const sorted = sortByName(rows);
  return { on: sorted.filter((r) => r.onKaryavali), notOn: sorted.filter((r) => !r.onKaryavali) };
}

/** Splits into chunks of at most `size`. */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Matches numbers in batches (the server caps one call). Batches run one after another; matches
 * from successful batches are kept even if a later batch fails, and the first error is reported.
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
  for (const batch of chunk(unique, batchSize)) {
    try {
      const result = await call(batch);
      for (const m of result) {
        matches[m.phoneE164] = {
          personId: m.personId,
          state: m.state,
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
        };
      }
      checked.push(...batch);
    } catch (e) {
      error ??= e;
    }
  }
  return { matches, checked, error };
}
