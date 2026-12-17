import * as React from 'react';

import { startAttachmentOutbox } from '@/data/attachments';
import {
  refreshContacts,
  startPhoneNames,
  subscribeManualContacts,
} from '@/features/contacts/data/contacts-service';
import { syncTimeZone, usePrefs } from '@/features/notifications/data/prefs';
import { startPush } from '@/features/notifications/data/push';
import { detectAfterRefresh, flushPendingMoves } from '@/features/number-change';
import { flushPendingLocale } from '@/features/onboarding/data/locale';
import { flushPendingName } from '@/features/profile/data/save-profile';
import { flushPendingShares } from '@/features/tasks/data/share';
import { useIsOnline } from '@/hooks/use-network';
import { useAuthStore } from '@/stores/auth';

/**
 * Background work while the shell is mounted:
 * - keep manual contacts (people/{pid}/contacts) in sync;
 * - on app open, re-match people and, when access is already granted, re-read contacts (never
 *   prompts);
 * - send a name (and a language, D16) saved offline once the connection is back;
 * - M2b: push (token, taps, foreground), the prefs time zone, attachment uploads, queued
 *   WhatsApp share records and "Move my tasks" (P8) once online, number-change detection after
 *   each contacts refresh (F9).
 */
export function useSignedInEffects() {
  const pid = useAuthStore((s) => s.pid);
  const online = useIsOnline();

  React.useEffect(() => {
    if (!pid) return;
    const stops = [subscribeManualContacts(pid), startPhoneNames(pid)];
    return () => stops.forEach((stop) => stop());
  }, [pid]);

  React.useEffect(() => {
    if (!pid) return;
    void (async () => {
      await refreshContacts().catch(() => undefined);
      detectAfterRefresh();
    })();
  }, [pid]);

  React.useEffect(() => {
    if (!pid) return;
    startAttachmentOutbox();
    return startPush(pid);
  }, [pid]);

  const { prefs, loading: prefsLoading } = usePrefs();
  React.useEffect(() => {
    if (pid && !prefsLoading) syncTimeZone(prefs);
  }, [pid, prefsLoading, prefs]);

  React.useEffect(() => {
    if (!online) return;
    void flushPendingName();
    void flushPendingLocale();
    void flushPendingShares();
    void flushPendingMoves();
  }, [online]);
}
