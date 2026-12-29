import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';

import { defaultCountry } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';

import { sharedEntries, sharedRows } from '../domain/shared-rows';
import { useContactsStore } from '../stores/contacts';

import type { PersonRow } from '../domain/people';

/**
 * All person rows (device contacts + manual contacts) with match info and display names. Worked out
 * once for all callers, so any row on a list can use it.
 */
export function usePeopleRows(): PersonRow[] {
  const { device, manual, matches } = useContactsStore(
    useShallow((s) => ({ device: s.device, manual: s.manual, matches: s.matches })),
  );
  const own = useAuthStore((s) => s.user?.phoneNumber ?? null);
  return React.useMemo(
    () => sharedRows(sharedEntries(device, manual, defaultCountry().callingCode, own), matches),
    [device, manual, matches, own],
  );
}
