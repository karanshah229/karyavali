import { Stack } from 'expo-router';
import * as React from 'react';

import { renderHeaderTitle } from '@/components/navigation/header-title';
import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * P1 Profile and settings with its own navigation stack (ux-spec §6: an iOS sheet with its own
 * stack, an Android push). P4 Add by phone number is a sheet on top.
 */
export default function ProfileLayout() {
  const { colors } = useColorScheme();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.foreground },
        headerTitle: renderHeaderTitle,
        headerStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="edit" />
      <Stack.Screen name="people" />
      <Stack.Screen name="groups/index" />
      <Stack.Screen name="groups/[groupId]" />
      <Stack.Screen name="appearance" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="about" />
      {/* M4: P11 Import and export, P13 Import, P12 Export (push in P1's stack, 12B.12). */}
      <Stack.Screen name="import-export" />
      <Stack.Screen name="import" />
      <Stack.Screen name="export" />
      <Stack.Screen name="add-person" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
