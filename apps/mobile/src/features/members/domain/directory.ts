import type { PublicPerson } from '@/data/people';
import { resolveDisplayName, type PersonRow } from '@/features/contacts/domain/people';

/** L2 people lookup by personId (pure part of usePersonDirectory). */
export type PersonInfo = {
  personId: string;
  /** L2: contact name, else profile name, else masked number. */
  name: string;
  avatarUrl: string | null;
  /** Not on Karyavali yet. */
  dormant: boolean;
  /** A number the viewer has for them (device or manual contact), else null. */
  phoneE164: string | null;
};

export type PersonDirectory = {
  get(personId: string): PersonInfo;
  nameOf(personId: string): string;
};

export type ContactHit = { localName: string | null; phoneE164: string };

const hitsByRows = new WeakMap<readonly PersonRow[], ReadonlyMap<string, ContactHit>>();

/** The viewer's contact for each known person; the first number wins. Once per list (KD-97). */
export function contactsByPerson(rows: readonly PersonRow[]): ReadonlyMap<string, ContactHit> {
  const known = hitsByRows.get(rows);
  if (known) return known;
  const map = new Map<string, ContactHit>();
  for (const r of rows) {
    const id = r.match?.personId;
    if (id && !map.has(id)) map.set(id, { localName: r.localName, phoneE164: r.phoneE164 });
  }
  hitsByRows.set(rows, map);
  return map;
}

/** Pure: builds the lookup from contacts, public profiles and the viewer's own profile. */
export function buildDirectory(args: {
  contactsByPerson: ReadonlyMap<string, ContactHit>;
  publicPeople: Readonly<Record<string, PublicPerson>>;
  viewer: { personId: string | null; name: string | null; avatarUrl: string | null };
  fallbackName: string;
}): PersonDirectory {
  const { contactsByPerson, publicPeople, viewer, fallbackName } = args;
  const get = (personId: string): PersonInfo => {
    const pub = publicPeople[personId];
    const contact = contactsByPerson.get(personId);
    if (personId === viewer.personId) {
      return {
        personId,
        name: viewer.name ?? pub?.displayName ?? fallbackName,
        avatarUrl: viewer.avatarUrl ?? pub?.avatarUrl ?? null,
        dormant: false,
        phoneE164: null,
      };
    }
    const name = contact
      ? resolveDisplayName(contact.localName, pub?.displayName, contact.phoneE164)
      : pub?.displayName?.trim() || pub?.phoneMasked || fallbackName;
    return {
      personId,
      name,
      avatarUrl: pub?.avatarUrl ?? null,
      dormant: pub ? pub.state !== 'active' : false,
      phoneE164: contact?.phoneE164 ?? null,
    };
  };
  return { get, nameOf: (id) => get(id).name };
}
