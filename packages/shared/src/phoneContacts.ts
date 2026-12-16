/**
 * Contact names for the web app (owner decision 2026-12-16): each phone saves the names of contacts
 * who have a Karyavali person (active, or invited by someone), and nothing about anyone else.
 * people/{pid}/phoneContacts/{deviceId}: one doc per phone, readable by its owner only, rewritten
 * after each contacts check and deleted when contacts are turned off or on sign-out.
 */
import { isValidE164 } from './phone';
import { ContractError } from './validation';

export interface PhoneContactName {
  name: string;
  phoneE164: string;
}

export interface PhoneContacts<TS = unknown> {
  people: PhoneContactName[];
  updatedAt: TS;
}

export const PHONE_CONTACTS_MAX = 2000;
export const PHONE_CONTACT_NAME_MAX = 100;

/** Sorted by number, one per number, so an unchanged list is recognised and not written again. */
export function buildPhoneContacts<TS>(
  people: readonly PhoneContactName[],
  now: TS,
): PhoneContacts<TS> {
  const byNumber = new Map<string, PhoneContactName>();
  for (const { name, phoneE164 } of people) {
    if (!isValidE164(phoneE164)) throw new ContractError('invalid', 'phoneE164');
    const trimmed = name.trim().slice(0, PHONE_CONTACT_NAME_MAX);
    if (trimmed && !byNumber.has(phoneE164)) byNumber.set(phoneE164, { name: trimmed, phoneE164 });
  }
  const sorted = [...byNumber.values()].sort((a, b) => (a.phoneE164 < b.phoneE164 ? -1 : 1));
  return { people: sorted.slice(0, PHONE_CONTACTS_MAX), updatedAt: now };
}

/** Names from all of a person's phones; the most recently updated phone wins for a number. */
export function mergePhoneContacts(
  docs: readonly { people?: unknown; updatedAtMs: number | null }[],
): PhoneContactName[] {
  const out = new Map<string, PhoneContactName>();
  const newestFirst = [...docs].sort(
    (a, b) => (b.updatedAtMs ?? Infinity) - (a.updatedAtMs ?? Infinity),
  );
  for (const doc of newestFirst) {
    if (!Array.isArray(doc.people)) continue;
    for (const entry of doc.people as Partial<PhoneContactName>[]) {
      if (typeof entry?.name !== 'string' || typeof entry.phoneE164 !== 'string') continue;
      if (!out.has(entry.phoneE164))
        out.set(entry.phoneE164, { name: entry.name, phoneE164: entry.phoneE164 });
    }
  }
  return [...out.values()];
}
