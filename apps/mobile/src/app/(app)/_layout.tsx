import { Stack } from 'expo-router';
import * as React from 'react';

import { PrimingSheetHost } from '@/features/notifications';
import { NumberChangedHost } from '@/features/number-change';
import { QuickAddHost } from '@/features/quick-add';
import { useSignedInEffects } from '@/features/session/use-signed-in-effects';
import { useTabMemory } from '@/features/session/use-tab-memory';
import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = { initialRouteName: '(tabs)' };

/** Signed-in area: the tab shell (Settings is a tab, D3) plus task detail over it. */
export default function AppLayout() {
  const { colors } = useColorScheme();
  useSignedInEffects();
  // Opens the last-used tab (My Tasks the first time) and remembers tab switches (ux-spec S1).
  useTabMemory();
  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        {/* Task detail and History, pushed over the tabs (tab bar hidden). */}
        <Stack.Screen name="project" />
      </Stack>
      {/* T2 Quick add, opened from My Tasks and project screens (openQuickAdd). */}
      <QuickAddHost />
      {/* M2b: notification priming card (F6) and P8 Number changed (F9). */}
      <PrimingSheetHost />
      <NumberChangedHost />
    </>
  );
}
