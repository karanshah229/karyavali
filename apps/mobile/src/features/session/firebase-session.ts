import { getIdTokenResult, onAuthStateChanged, signOut } from '@react-native-firebase/auth';
import { doc, onSnapshot } from '@react-native-firebase/firestore';

import { paths, type Person } from '@karyavali/shared';

import { resetAttachmentOutbox } from '@/data/attachments';
import { useOnboardingStore } from '@/features/auth/stores/onboarding';
import { removePhoneNames } from '@/features/contacts/data/phone-names';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { useLocalChanges } from '@/features/history';
import { useInboxUi } from '@/features/inbox/stores/inbox-ui';
import { unregisterDevice } from '@/features/notifications/data/push';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { useNumberChange } from '@/features/number-change/stores/number-change';
import { useLocalProfile } from '@/features/profile/stores/local-profile';
import { useRecentSearches } from '@/features/search/stores/recent-searches';
import { usePendingShares } from '@/features/tasks/data/share';
import { useLocaleStore } from '@/i18n/locale';
import { useTimeStyleStore } from '@/i18n/time-style';
import { auth, clearLocalFirestore, db } from '@/lib/firebase';
import { useUiStore } from '@/stores/ui';

import { confirmSignedOut } from './saved-sign-in';

import type { SessionDeps } from './session-controller';

/** Real Firebase implementation of the session dependencies. */
export const firebaseSessionDeps: SessionDeps = {
  onAuthChanged(callback) {
    let answers = 0;
    const stop = onAuthStateChanged(auth(), (user) => {
      answers += 1;
      if (!user) {
        if (answers > 1) callback(null);
        else
          confirmSignedOut(() => {
            if (answers === 1) callback(null);
          });
        return;
      }
      // Signed in: the sent code is used up (same tick as the session update, see code-screen).
      useOnboardingStore.getState().clear();
      callback({
        uid: user.uid,
        phoneNumber: user.phoneNumber,
        readClaims: async (force) => {
          const result = await getIdTokenResult(user, force);
          return { claims: (result.claims ?? {}) as Record<string, unknown> };
        },
      });
    });
    return () => {
      answers += 1;
      stop();
    };
  },
  subscribePerson(pid, onData, onError) {
    return onSnapshot(
      doc(db(), paths.person(pid)),
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        const person = snap.data() as Partial<Person>;
        // A language picked on another phone, unless one was picked on this phone (D16).
        useLocaleStore.getState().adopt(person.locale);
        onData({ displayName: person.displayName ?? null, avatarUrl: person.avatarUrl ?? null });
      },
      onError,
    );
  },
};

/**
 * Signs out and removes this account's data from the phone (Firestore cache, contact matches,
 * local profile). Callers check for pending writes and connectivity first (ux-spec P1).
 */
export async function signOutAndClear(): Promise<void> {
  // This phone stops getting this account's pushes (needs the session to delete the doc).
  await Promise.race([removePhoneNames(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  await unregisterDevice().catch(() => undefined);
  await signOut(auth());
  try {
    await clearLocalFirestore();
  } catch {
    // Clearing can fail if a listener is still attached; the next sign-in's data replaces it.
  }
  useContactsStore.getState().reset();
  useLocalProfile.getState().reset();
  useOnboardingStore.getState().clear();
  // The next person to sign in on this phone starts on My Tasks.
  useUiStore.getState().reset();
  // Local History entries and recent searches belong to this account.
  useLocalChanges.getState().reset();
  useRecentSearches.getState().clear();
  // M2b: per-account Inbox filter, priming memory, P8 queue, queued shares and uploads.
  useInboxUi.getState().reset();
  useNotifyLocal.getState().reset();
  useNumberChange.getState().reset();
  usePendingShares.getState().reset();
  // KD-98: "Show times as" is personal.
  useTimeStyleStore.getState().reset();
  resetAttachmentOutbox();
}
