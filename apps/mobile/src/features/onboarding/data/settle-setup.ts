import { loadPermission } from '@/features/contacts/data/contacts-service';
import { readPermission } from '@/features/notifications/data/push';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { whenHydrated } from '@/lib/persist';

import { useSetupStore } from '../stores/setup';

/** Setup must never keep the app closed: a read that takes longer counts as nothing to ask. */
const READ_TIMEOUT_MS = 3000;

function within<T>(work: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([
    work.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), READ_TIMEOUT_MS)),
  ]);
}

/**
 * Reads both permissions without asking and drops the slides that have nothing to ask: already
 * allowed, already refused, or not available (contacts in a browser, a browser without push,
 * notifications before Android 13).
 */
export async function settleSetup(): Promise<void> {
  // The "asked before" flag of Android notifications is in the second store.
  await within(whenHydrated(useSetupStore), undefined);
  await within(whenHydrated(useNotifyLocal), undefined);
  const done = useSetupStore.getState();
  const [askContacts, askNotifications] = await Promise.all([
    !done.contacts &&
      within(
        loadPermission().then((p) => p.status === 'undetermined' && p.canAskAgain),
        false,
      ),
    !done.notifications &&
      within(
        readPermission().then((status) => status === 'undetermined'),
        false,
      ),
  ]);
  useSetupStore.setState({
    contacts: !askContacts,
    notifications: !askNotifications,
    settled: true,
  });
}
