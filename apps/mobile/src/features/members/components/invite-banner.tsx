import { Info } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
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
};

/**
 * T3 Not-on-Karyavali invite banner (ux-spec 12.4.3), placed by mobile-task under Properties.
 * M2a: "Send invite" opens the system share sheet with the task invite (12.13). Hides itself when
 * nobody qualifies, after "Not now" for these people, or once they join or are unassigned.
 */
export function InviteBanner({ taskId, taskTitle, assigneeIds }: InviteBannerProps) {
  const directory = usePersonDirectory(assigneeIds);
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

  return (
    <View testID={TestIds.inviteBanner.banner} className="flex-row gap-3 rounded-xl bg-muted p-3">
      <Icon as={Info} size={20} className="mt-0.5 text-muted-foreground" />
      <View className="flex-1 gap-2">
        <Text variant="subhead">{inviteBannerText(people.map((p) => p.name))}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            variant="secondary"
            testID={TestIds.inviteBanner.send}
            onPress={() => void shareInvite({ kind: 'task', task: taskTitle })}
          >
            <Text>{MS.banner.sendInvite}</Text>
          </Button>
          <Button
            variant="ghost"
            testID={TestIds.inviteBanner.notNow}
            onPress={() => useInviteBannerDismissals.getState().dismiss(key)}
          >
            <Text>{MS.banner.notNow}</Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
