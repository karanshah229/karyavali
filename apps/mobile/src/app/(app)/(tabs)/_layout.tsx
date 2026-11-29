import { NativeTabs } from 'expo-router/native-tabs';
import * as React from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * App shell tabs (ux-spec §5, S1): native tab bar, icons with always-visible labels.
 * Tab icons are platform symbols (SF Symbols / Material Symbols, design-tokens.md §9).
 *
 * M2 inserts Inbox between Projects and Search: add src/app/(app)/(tabs)/(inbox)/ and
 *   <NativeTabs.Trigger name="(inbox)"> with sf="tray", md="inbox", label "Inbox" and a Badge.
 * Search stays trailing.
 */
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
      <NativeTabs.Trigger name="(my-tasks)">
        <NativeTabs.Trigger.Icon sf="checklist" md="checklist" />
        <NativeTabs.Trigger.Label>My Tasks</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(projects)">
        <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder" />
        <NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(search)" role="search">
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
