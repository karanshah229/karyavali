import { Stack } from 'expo-router';
import * as React from 'react';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';
import { S } from '@/i18n';

/** Deep links such as /profile/notifications keep P1 Settings underneath (Back returns to it). */
export const unstable_settings = { initialRouteName: 'profile/index' };

/**
 * Settings tab (ux-spec §5, P1; D3): P1 Settings and its pages pushed in the tab's own stack.
 * URLs stay under /profile. P4 Add by phone number is a sheet on top.
 */
export default function SettingsLayout() {
  return (
    <TabStack>
      <Stack.Screen name="profile/index" options={tabRootOptions(S.shell.tabs.settings)} />
      <Stack.Screen name="profile/edit" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/people" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/groups/index" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/groups/[groupId]" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/appearance" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/notifications" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/about" options={{ headerLargeTitleEnabled: false }} />
      {/* KD-36: P17 Delete account. */}
      <Stack.Screen name="profile/delete-account" options={{ headerLargeTitleEnabled: false }} />
      {/* P14 Language (D16). */}
      <Stack.Screen name="profile/language" options={{ headerLargeTitleEnabled: false }} />
      {/* M4: P11 Import and export, P13 Import, P12 Export (push, 12B.12). */}
      <Stack.Screen name="profile/import-export" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/import" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen name="profile/export" options={{ headerLargeTitleEnabled: false }} />
      {/* F-4d ix: P15 WhatsApp templates, P16 template (push). */}
      <Stack.Screen
        name="profile/share-templates/index"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="profile/share-templates/[templateId]"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="profile/add-person"
        options={{ presentation: 'modal', headerLargeTitleEnabled: false }}
      />
    </TabStack>
  );
}
