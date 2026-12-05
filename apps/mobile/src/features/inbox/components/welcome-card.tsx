import { useRouter } from 'expo-router';
import { UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { deviceClock, saveDismissedCard, usePrefs } from '@/features/notifications/data/prefs';
import { formatClock } from '@/features/notifications/domain/push-logic';
import { useUiStore } from '@/stores/ui';

import { useItemsBeforeClaim, useOwnPerson } from '../data/inbox';
import { welcomeModel } from '../domain/welcome';
import { INBOX_PATH } from '../navigation';
import { IS } from '../strings';

/**
 * One-time welcome card at the top of My Tasks for a person who was added or assigned before
 * they signed up (ux-spec 12.13 step 3). "Open Inbox" or "Got it" dismiss it for good (prefs).
 */
export function WelcomeCard() {
  const router = useRouter();
  const person = useOwnPerson();
  const { prefs, loading } = usePrefs();
  const dismissed = !!prefs.dismissedCards.welcome;
  const enabled = !loading && !dismissed && !!person?.claimedAtMs;
  const items = useItemsBeforeClaim(person?.claimedAtMs ?? null, enabled);
  const actorIds = React.useMemo(
    () => [...new Set(items.data.flatMap((i) => i.actorIds))],
    [items.data],
  );
  const directory = usePersonDirectory(actorIds);
  // Dismissed on this phone at once, even before the prefs write comes back.
  const [hidden, setHidden] = React.useState(false);
  if (!enabled || hidden || items.loading) return null;
  const { uses24h } = deviceClock();
  const model = welcomeModel(items.data, {
    nameOf: directory.nameOf,
    formatTime: (ms) => formatClock(ms, uses24h),
  });
  if (!model) return null;

  const dismiss = () => {
    setHidden(true);
    saveDismissedCard('welcome');
  };

  return (
    <View testID={TestIds.welcomeCard.card} className="mx-4 mb-3 gap-3 rounded-xl bg-card p-4">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary-tint">
          <Icon as={UsersRound} size={20} className="text-primary" />
        </View>
        <Text testID={TestIds.welcomeCard.title} variant="headline" className="flex-1">
          {model.title}
        </Text>
      </View>
      <View className="gap-1">
        {model.lines.map((segments, i) => (
          <Text key={i} testID={TestIds.welcomeCard.line(i)} variant="subhead">
            {segments.map((s, j) => (
              <Text key={j} variant="subhead" className={s.bold ? 'font-semibold' : undefined}>
                {s.text}
              </Text>
            ))}
          </Text>
        ))}
        {model.more ? (
          <Text variant="footnote" className="text-muted-foreground">
            {model.more}
          </Text>
        ) : null}
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Button
          variant="secondary"
          testID={TestIds.welcomeCard.openInbox}
          onPress={() => {
            dismiss();
            useUiStore.getState().setLastTab('inbox');
            router.navigate(INBOX_PATH as never);
          }}
        >
          <Text>{IS.welcome.openInbox}</Text>
        </Button>
        <Button variant="ghost" testID={TestIds.welcomeCard.dismiss} onPress={dismiss}>
          <Text>{IS.welcome.gotIt}</Text>
        </Button>
      </View>
    </View>
  );
}
