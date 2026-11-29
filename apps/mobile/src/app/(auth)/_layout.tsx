import { Stack } from 'expo-router';
import * as React from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { selectStatus, useAuthStore } from '@/stores/auth';

/** Signed-out entry point is Welcome (O1), whatever URL the guard redirected from. */
export const unstable_settings = { initialRouteName: 'welcome' };

export default function AuthLayout() {
  const { colors } = useColorScheme();
  const status = useAuthStore(selectStatus);
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTitle: '',
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: colors.primary,
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="phone" />
        <Stack.Screen name="code" />
      </Stack.Protected>
      {/* Signed in, no name yet: no Back (ux-spec O5). */}
      <Stack.Protected guard={status === 'needsProfile'}>
        <Stack.Screen
          name="create-profile"
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack.Protected>
    </Stack>
  );
}
