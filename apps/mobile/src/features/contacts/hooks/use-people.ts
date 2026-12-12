import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';

import { defaultCountry } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';

import { buildEntries, toRows, type PersonRow } from '../domain/people';
import { useContactsStore } from '../stores/contacts';

/** All person rows (device contacts + manual contacts) with match info and display names. */
export function usePeopleRows(): PersonRow[] {
  const { device, manual, matches } = useContactsStore(
    useShallow((s) => ({ device: s.device, manual: s.manual, matches: s.matches })),
  );
  const own = useAuthStore((s) => s.user?.phoneNumber ?? null);
  return React.useMemo(
    () => toRows(buildEntries(device, manual, defaultCountry().callingCode, own), matches),
    [device, manual, matches, own],
  );
}
