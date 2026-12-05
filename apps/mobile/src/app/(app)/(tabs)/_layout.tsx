import { NativeTabs } from 'expo-router/native-tabs';
import * as React from 'react';
import { Platform } from 'react-native';

import { inboxBadgeLabel } from '@karyavali/shared';

import { useUnreadCount } from '@/features/inbox';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, S } from '@/i18n';
import { setAppBadge } from '@/lib/notify-native';

/**
 * App shell tabs (ux-spec §5, S1): native tab bar, icons with always-visible labels.
 * Tab icons are platform symbols (SF Symbols / Material Symbols, design-tokens.md §9).
 *
 * M2b inserts Inbox third, with the unread badge ("99+" above 99, none at 0; 12.2). The iOS app
 * icon badge follows the same count. Search stays trailing.
 */
/** My Tasks is the home tab (ux-spec S1, A1). */
export const unstable_settings = { initialRouteName: '(my-tasks)' };

export default function TabsLayout() {
  const { colors } = useColorScheme();
  const unread = useUnreadCount();
  const badge = inboxBadgeLabel(unread);
  React.useEffect(() => setAppBadge(unread), [unread]);
  return (
    <NativeTabs
      tintColor={colors.primary}
      iconColor={{ default: colors.mutedForeground, selected: colors.primary }}
      labelStyle={{
        default: { color: colors.mutedForeground },
        selected: { color: colors.primary },
      }}
      backgroundColor={colors.card}
      indicatorColor={colors.primaryTint}
      // Material shows only the selected label once there are 4+ tabs ("auto"); ux-spec §5 wants
      // every label visible (lost when Inbox became the 4th tab).
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger name="(my-tasks)" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf="checklist" md="checklist" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.myTasks}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(projects)" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.projects}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(inbox)"
        indicatorColor={colors.primaryTint}
        // iOS adds the badge value to the label natively; Android needs it spelled out (12.2).
        accessibilityLabel={
          Platform.OS === 'android' && badge
            ? fmt(S.shell.inboxUnreadLabel, { n: unread })
            : undefined
        }
      >
        <NativeTabs.Trigger.Icon sf={{ default: 'tray', selected: 'tray.fill' }} md="inbox" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.inbox}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!badge}>{badge ?? undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(search)" role="search" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.search}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
