import { Stack } from 'expo-router';
import * as React from 'react';
import { Platform } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

/** Signed-in area: the tab shell plus screens that cover it (Profile and settings). */
export default function AppLayout() {
  const { colors } = useColorScheme();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.foreground },
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      {/* P1: a large sheet on iOS, a push on Android (ux-spec §6). */}
      <Stack.Screen
        name="profile"
        options={{ presentation: Platform.OS === 'ios' ? 'modal' : 'card' }}
      />
    </Stack>
  );
}
