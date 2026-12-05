/**
 * F9 / L7 phone number change detection (pure). A change is a device contact slot (contact id +
 * number label) whose number now differs from the one remembered for it, where the old number
 * belonged to a person on record. Name matching alone never triggers it. Only slots of people on
 * record are remembered (never the rest of the address book), and only on this phone.
 */
import type { DeviceContact, MatchInfo } from '@/features/contacts/domain/people';

export type SlotMemory = { phoneE164: string; personId: string };
export type SlotSnapshot = Record<string, SlotMemory>;

export type NumberChange = {
  personId: string;
  contactName: string | null;
  oldPhoneE164: string;
  newPhoneE164: string;
  /** The "number changed" Inbox row, when one was filed ("Decide later"). */
  inboxItemId?: string | null;
};

export const changeKey = (c: Pick<NumberChange, 'personId' | 'newPhoneE164'>) =>
  `${c.personId}:${c.newPhoneE164}`;

type Normalise = (phone: DeviceContact['phones'][number]) => string | null;

/** Slot key per number of a contact; labels used twice in one contact are ambiguous (skipped). */
export function contactSlots(
  contact: DeviceContact,
  normalise: Normalise,
): { slot: string; phoneE164: string }[] {
  const counts = new Map<string, number>();
  const label = (p: DeviceContact['phones'][number]) => (p.label ?? '').trim().toLowerCase();
  for (const p of contact.phones) counts.set(label(p), (counts.get(label(p)) ?? 0) + 1);
  const out: { slot: string; phoneE164: string }[] = [];
  for (const p of contact.phones) {
    if ((counts.get(label(p)) ?? 0) > 1) continue;
    const phoneE164 = normalise(p);
    if (phoneE164) out.push({ slot: `${contact.id}|${label(p)}`, phoneE164 });
  }
  return out;
}

/**
 * Compares the address book with the remembered slots. Returns the changes and the snapshot to
 * remember next (people on record only). The first run only builds the snapshot.
 */
export function detectNumberChanges(args: {
  snapshot: SlotSnapshot;
  contacts: readonly DeviceContact[];
  matches: Readonly<Record<string, MatchInfo>>;
  normalise: Normalise;
}): { changes: NumberChange[]; next: SlotSnapshot } {
  const { snapshot, contacts, matches, normalise } = args;
  const next: SlotSnapshot = {};
  const changes: NumberChange[] = [];
  for (const contact of contacts) {
    for (const { slot, phoneE164 } of contactSlots(contact, normalise)) {
      const before = snapshot[slot];
      const match = matches[phoneE164];
      if (before && before.phoneE164 !== phoneE164) {
        if (match?.personId !== before.personId)
          changes.push({
            personId: before.personId,
            contactName: contact.name,
            oldPhoneE164: before.phoneE164,
            newPhoneE164: phoneE164,
          });
        next[slot] = { phoneE164, personId: match?.personId ?? before.personId };
      } else if (match?.personId) next[slot] = { phoneE164, personId: match.personId };
      else if (before) next[slot] = before;
    }
  }
  return { changes, next };
}

/** Adds changes to the queue, skipping ones already queued or already handled. */
export function enqueueChanges(
  queue: readonly NumberChange[],
  changes: readonly NumberChange[],
  handled: Readonly<Record<string, true>>,
): NumberChange[] {
  const out = [...queue];
  for (const c of changes) {
    const key = changeKey(c);
    if (handled[key] || out.some((q) => changeKey(q) === key)) continue;
    out.push(c);
  }
  return out;
}

/** "+91 98765 43210 → +91 91234 56789" spoken (12.12). */
export function numbersLabel(oldFormatted: string, newFormatted: string): string {
  const spell = (s: string) => s.replace(/^\+/, 'plus ');
  return `Old number ${spell(oldFormatted)}. New number ${spell(newFormatted)}.`;
}
