import { httpsCallable } from '@react-native-firebase/functions';

import {
  NUMBER_CHANGE_CALLABLES,
  type ReassignPersonRequest,
  type ReassignPersonResult,
} from '@karyavali/shared';

import { normaliseContactNumber } from '@/features/contacts/domain/people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { resolveNumberChanged } from '@/features/inbox/data/inbox';
import { functions } from '@/lib/firebase';
import { defaultCountry } from '@/lib/phone';

import { detectNumberChanges, type NumberChange } from '../domain/detect';
import { useNumberChange } from '../stores/number-change';

/** `reassignPerson` callable (asia-south1; shared numberChange.ts). */
export async function reassignPerson(req: ReassignPersonRequest): Promise<ReassignPersonResult> {
  const call = httpsCallable<ReassignPersonRequest, ReassignPersonResult>(
    functions(),
    NUMBER_CHANGE_CALLABLES.reassignPerson,
  );
  return (await call(req)).data;
}

/**
 * After a contacts refresh (F9 trigger): compares contact slots with the remembered ones and
 * queues P8 for each changed person. Runs only when the address book was read.
 */
export function detectAfterRefresh(): void {
  const { device, deviceLoaded, matches, permission } = useContactsStore.getState();
  if (!deviceLoaded || permission.status !== 'granted') return;
  const store = useNumberChange.getState();
  const calling = defaultCountry().callingCode;
  const { changes, next } = detectNumberChanges({
    snapshot: store.snapshot,
    contacts: device,
    matches,
    normalise: (p) => normaliseContactNumber(p, calling),
  });
  store.setSnapshot(next);
  if (changes.length > 0) store.add(changes);
}

/** "Move my tasks" confirmed offline: send each once back online ("Will finish when you're online."). */
export async function flushPendingMoves(): Promise<void> {
  const { pendingMoves } = useNumberChange.getState();
  for (const change of pendingMoves) {
    try {
      await reassignPerson({
        fromPersonId: change.personId,
        toPhoneE164: change.newPhoneE164,
        scope: 'all_mine',
      });
      useNumberChange.getState().clearMove(change);
      if (change.inboxItemId) resolveNumberChanged(change.inboxItemId);
    } catch (error) {
      const code = String((error as { code?: unknown }).code ?? '');
      // Refused for good (same person, unknown): drop it; network errors retry next time.
      if (code.includes('failed-precondition') || code.includes('not-found'))
        useNumberChange.getState().clearMove(change);
    }
  }
}

export type { NumberChange };
