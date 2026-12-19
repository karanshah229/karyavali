import { Info } from 'lucide-react-native';
import * as React from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { Callout } from '@/components/callout';
import { TestIds } from '@/constants/test-ids';
import { useWhatsAppInstalled } from '@/features/tasks/data/share';
import { persistStorage } from '@/lib/persist';

import { shareInvite } from '../data/invites';
import { bannerDismissKey, inviteBannerText } from '../domain/invite';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

/** "Not now" per task and people, on this device (12.4.3). */
type DismissState = { dismissed: Record<string, true>; dismiss(key: string): void };

export const useInviteBannerDismissals = create<DismissState>()(
  persist(
    (set) => ({
      dismissed: {},
      dismiss: (key) => set((s) => ({ dismissed: { ...s.dismissed, [key]: true } })),
    }),
    { name: 'karyavali.invite-banner', storage: persistStorage },
  ),
);

type InviteBannerProps = {
  taskId: string;
  taskTitle: string;
  /** The task's assigneeIds; the banner picks the dormant ones the viewer has a number for. */
  assigneeIds: readonly string[];
  /** M2b: opens T11 with only these dormant people ticked ("Send on WhatsApp"). */
  onSendWhatsApp?: (personIds: string[]) => void;
  /** Spacing from the caller; nothing is drawn when the banner hides. */
  className?: string;
};

/**
 * T3 Not-on-Karyavali invite banner (ux-spec 12.4.3), placed by mobile-task at the top of the task
 * with the other banners (KD-28).
 * M2b: "Send on WhatsApp" opens T11 with those people ticked when WhatsApp is installed; otherwise
 * "Send invite" opens the system share sheet with the task invite (12.13). Hides itself when
 * nobody qualifies, after "Not now" for these people, or once they join or are unassigned.
 */
export function InviteBanner({
  taskId,
  taskTitle,
  assigneeIds,
  onSendWhatsApp,
  className,
}: InviteBannerProps) {
  const directory = usePersonDirectory(assigneeIds);
  const whatsApp = useWhatsAppInstalled();
  const dismissed = useInviteBannerDismissals((s) => s.dismissed);
  const people = assigneeIds
    .map((id) => directory.get(id))
    .filter((p) => p.dormant && !!p.phoneE164);
  if (people.length === 0) return null;
  const key = bannerDismissKey(
    taskId,
    people.map((p) => p.personId),
  );
  if (dismissed[key]) return null;
  const useWhatsApp = whatsApp === true && !!onSendWhatsApp;

  return (
    <Callout
      testID={TestIds.inviteBanner.banner}
      className={className}
      icon={Info}
      actions={[
        {
          label: useWhatsApp ? MS.banner.sendOnWhatsApp : MS.banner.sendInvite,
          testID: TestIds.inviteBanner.send,
          onPress: () =>
            useWhatsApp
              ? onSendWhatsApp?.(people.map((p) => p.personId))
              : void shareInvite({ kind: 'task', task: taskTitle }),
        },
        {
          label: MS.banner.notNow,
          testID: TestIds.inviteBanner.notNow,
          onPress: () => useInviteBannerDismissals.getState().dismiss(key),
        },
      ]}
    >
      {inviteBannerText(people.map((p) => p.name))}
    </Callout>
  );
}
