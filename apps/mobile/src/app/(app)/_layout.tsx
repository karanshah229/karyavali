import { Stack } from 'expo-router';
import * as React from 'react';
import { Platform } from 'react-native';

import { useSignedInEffects } from '@/features/session/use-signed-in-effects';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** Signed-in area: the tab shell plus Profile and settings (its own stack). */
export default function AppLayout() {
  const { colors } = useColorScheme();
  useSignedInEffects();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" />
      {/* P1: a large sheet on iOS, a push on Android (ux-spec §6). */}
      <Stack.Screen
        name="profile"
        options={{ presentation: Platform.OS === 'ios' ? 'modal' : 'card' }}
      />
    </Stack>
  );
}
