import { Share } from 'react-native';

import { withResolvedMatch } from '@/features/contacts/domain/people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { ensureDormantPerson } from '@/lib/firebase/callables';

import { inviteMessage, type InviteKind } from '../domain/invite';

import type { PickedPerson } from '../domain/picker';

/**
 * Opens the system share sheet with the prefilled invite (ux-spec 12.13). The user picks the app
 * and the chat; nothing is logged (A30). Resolves false when the sheet failed to open.
 */
export async function shareInvite(invite: InviteKind): Promise<boolean> {
  try {
    await Share.share({ message: inviteMessage(invite) });
    return true;
  } catch {
    return false;
  }
}

export type ResolvedPerson = PickedPerson & { personId: string; state: 'active' | 'dormant' };

/**
 * personIds for picked people. Numbers not known to the server get a dormant record through
 * `ensureDormantPerson` (needs a connection; the caller queues it while offline).
 */
export async function resolvePeople(people: readonly PickedPerson[]): Promise<ResolvedPerson[]> {
  const out: ResolvedPerson[] = [];
  for (const p of people) {
    if (p.personId && p.state) {
      out.push({ ...p, personId: p.personId, state: p.state });
      continue;
    }
    if (!p.phoneE164) continue;
    const { personId, state } = await ensureDormantPerson(p.phoneE164);
    // Remember the number's personId: without it the contact (matched as "Not on Karyavali yet")
    // never maps to the new dormant person, which then shows as a masked number, no invite banner.
    const contacts = useContactsStore.getState();
    contacts.set({ matches: withResolvedMatch(contacts.matches, p.phoneE164, personId, state) });
    out.push({ ...p, personId, state, dormant: state !== 'active' });
  }
  return out;
}
