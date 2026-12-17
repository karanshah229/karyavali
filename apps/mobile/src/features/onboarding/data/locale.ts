import { type AppLocale, useLocaleStore } from '@/i18n';
import { updateProfile } from '@/lib/firebase/callables';

let flushing: Promise<void> | null = null;

/** Sends a language picked on this phone to people/{pid}.locale. Safe to call repeatedly. */
export function flushPendingLocale(): Promise<void> {
  const { locale, unsynced } = useLocaleStore.getState();
  if (!unsynced || flushing) return flushing ?? Promise.resolve();
  flushing = updateProfile({ locale })
    .then(() => useLocaleStore.getState().markSynced(locale))
    .catch(() => {
      // Offline or server error: stays unsynced; retried on the next reconnect or launch.
    })
    .finally(() => {
      flushing = null;
    });
  return flushing;
}

/**
 * O6 language slide and P14 Language: applies at once on this phone, then saves it to the people
 * doc in the background (server text such as pushes follows people.locale, D16).
 */
export function chooseLocale(locale: AppLocale): void {
  const store = useLocaleStore.getState();
  if (store.chosen && store.locale === locale && !store.unsynced) return;
  const inFlight = flushing !== null;
  store.choose(locale);
  void flushPendingLocale().then(() => {
    // Picked again while an earlier pick was being sent: send the newer one too.
    if (inFlight && useLocaleStore.getState().unsynced) void flushPendingLocale();
  });
}
