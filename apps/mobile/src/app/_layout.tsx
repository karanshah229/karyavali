import '../../global.css';

import { PortalHost } from '@rn-primitives/portal';
import { SplashScreen, Stack } from 'expo-router';
import { ThemeProvider } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import * as React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SheetProvider } from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/toast';
import { useApplyTheme, useColorScheme } from '@/hooks/use-color-scheme';
import { selectStatus, useAuthStore } from '@/stores/auth';
import { NAV_THEME } from '@/theme/navigation';

export { ErrorBoundary } from 'expo-router';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useApplyTheme();
  const { colorScheme, isDark } = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider value={NAV_THEME[colorScheme]}>
          <SheetProvider>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            <RootNavigator />
            <Toaster />
            <PortalHost />
          </SheetProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Auth gate (Expo Router protected routes), driven by the auth store:
 *   signedOut    → (auth) Welcome → Phone → Code
 *   needsProfile → (auth) Your profile
 *   ready        → (app) tabs
 * The store is stubbed to "signedOut" until wave 2 wires Firebase Auth.
 */
function RootNavigator() {
  const status = useAuthStore(selectStatus);

  React.useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* (auth)/_layout.tsx splits this further: sign-in screens vs Your profile. */}
      <Stack.Protected guard={status === 'signedOut' || status === 'needsProfile'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
