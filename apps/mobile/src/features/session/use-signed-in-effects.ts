import * as React from 'react';

import {
  refreshContacts,
  subscribeManualContacts,
} from '@/features/contacts/data/contacts-service';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { flushPendingName } from '@/features/profile/data/save-profile';
import { useIsOnline } from '@/hooks/use-network';
import { useAuthStore } from '@/stores/auth';

/**
 * Background work while the shell is mounted:
 * - keep manual contacts (people/{pid}/contacts) in sync;
 * - on app open, re-read contacts and re-match when access is already granted (never prompts);
 * - send a name saved offline once the connection is back.
 */
export function useSignedInEffects() {
  const pid = useAuthStore((s) => s.pid);
  const online = useIsOnline();

  React.useEffect(() => {
    if (!pid) return;
    return subscribeManualContacts(pid);
  }, [pid]);

  React.useEffect(() => {
    if (!pid) return;
    void (async () => {
      const { permission } = useContactsStore.getState();
      if (permission.status === 'denied' || permission.status === 'undetermined') return;
      await refreshContacts().catch(() => undefined);
    })();
  }, [pid]);

  React.useEffect(() => {
    if (online) void flushPendingName();
  }, [online]);
}
