import { NativeTabs } from 'expo-router/native-tabs';
import * as React from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { S } from '@/i18n';

/**
 * App shell tabs (ux-spec §5, S1): native tab bar, icons with always-visible labels.
 * Tab icons are platform symbols (SF Symbols / Material Symbols, design-tokens.md §9).
 *
 * M2 inserts Inbox between Projects and Search: add src/app/(app)/(tabs)/(inbox)/ and
 *   <NativeTabs.Trigger name="(inbox)"> with sf="tray", md="inbox", label "Inbox" and a Badge.
 * Search stays trailing.
 */
/** My Tasks is the home tab (ux-spec S1, A1). */
export const unstable_settings = { initialRouteName: '(my-tasks)' };

export default function TabsLayout() {
  const { colors } = useColorScheme();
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
    >
      <NativeTabs.Trigger name="(my-tasks)" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf="checklist" md="checklist" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.myTasks}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(projects)" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.projects}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(search)" role="search" indicatorColor={colors.primaryTint}>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>{S.shell.tabs.search}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
