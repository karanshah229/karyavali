import { Stack } from 'expo-router';
import * as React from 'react';

import { MainLandmark } from '@/components/main-landmark';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLayout } from '@/hooks/use-layout';
import { selectStatus, useAuthStore } from '@/stores/auth';

/** Signed-out entry point is Welcome (O1), whatever URL the guard redirected from. */
export const unstable_settings = { initialRouteName: 'welcome' };

/** Wide web windows: sign-in is one narrow centred column. */
const COLUMN = { width: '100%', maxWidth: 440, maxHeight: 720, alignSelf: 'center' } as const;

export default function AuthLayout() {
  const { colors } = useColorScheme();
  const { wide } = useLayout();
  const status = useAuthStore(selectStatus);
  return (
    <MainLandmark>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerTitle: () => null,
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: colors.primary,
          headerStyle: { backgroundColor: colors.background },
          contentStyle: [{ backgroundColor: colors.background }, wide ? COLUMN : null],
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
    </MainLandmark>
  );
}
