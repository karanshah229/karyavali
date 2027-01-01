import '../../global.css';
import '@/lib/web/interop';

import { PortalHost } from '@rn-primitives/portal';
import { SplashScreen, Stack } from 'expo-router';
import { ThemeProvider } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import * as React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadTabIcons } from '@/components/navigation/tab-icons';
import { SheetProvider } from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/toast';
import { MarkPrinter } from '@/features/media-edit';
import { setBackgroundHandler } from '@/features/notifications/data/push';
import { captureEntryLink, dropEntryLink } from '@/features/session/entry-link';
import { firebaseSessionDeps, signOutAndClear } from '@/features/session/firebase-session';
import { canHideSplash, SPLASH_LIMIT_MS, useLaunch } from '@/features/session/launch';
import { retrySession, startSession } from '@/features/session/session-controller';
import { SessionScreen } from '@/features/session/session-screen';
import { useApplyTheme, useColorScheme } from '@/hooks/use-color-scheme';
import { useLocale } from '@/i18n';
import { selectStatus, useAuthStore } from '@/stores/auth';
import { NAV_THEME } from '@/theme/navigation';

export { ErrorBoundary } from 'expo-router';

void SplashScreen.preventAutoHideAsync();
// FCM data messages in the background (the system shows notification messages itself).
setBackgroundHandler();
// A cold-start deep link is opened once the session resolves to signed in (useTabMemory).
captureEntryLink();
// The tab bar's icons are ready before the bar shows (KD-82).
void loadTabIcons();

export default function RootLayout() {
  useApplyTheme();
  const { colorScheme, isDark } = useColorScheme();
  // D16: strings are read at render time; a new language re-mounts the screens so every one of
  // them (tab labels included) renders in it, without restarting the app.
  const locale = useLocale();

  React.useEffect(() => startSession(firebaseSessionDeps), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <ThemeProvider value={NAV_THEME[colorScheme]}>
            <SheetProvider>
              <StatusBar style={isDark ? 'light' : 'dark'} />
              <MarkPrinter />
              <RootNavigator key={locale} />
              <Toaster />
              <PortalHost />
            </SheetProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Auth gate (Expo Router protected routes), driven by the auth store (src/stores/auth.ts):
 *   loading                → splash (also while `ready` has not reached its first screen, KD-82)
 *   signedOut              → (auth) Welcome → Phone → Code
 *   settingUp/setupFailed  → session screen (not a route)
 *   needsProfile           → (auth) Your profile
 *   ready                  → (app) tabs
 */
function RootNavigator() {
  const status = useAuthStore(selectStatus);

  const firstScreenReady = useLaunch((s) => s.firstScreenReady);
  const hideSplash = canHideSplash(status, firstScreenReady);

  React.useEffect(() => {
    if (hideSplash) {
      // One frame later, so the first screen is drawn when the splash goes.
      const frame = requestAnimationFrame(() => void SplashScreen.hideAsync());
      return () => cancelAnimationFrame(frame);
    }
    if (status === 'loading') return;
    const timer = setTimeout(() => void SplashScreen.hideAsync(), SPLASH_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [status, hideSplash]);

  React.useEffect(() => {
    // Signed out at launch: Welcome, and the launch link does not survive sign-in / sign-up.
    if (status === 'signedOut' || status === 'needsProfile') dropEntryLink();
  }, [status]);

  if (status === 'loading') return null;
  if (status === 'settingUp' || status === 'setupFailed') {
    return (
      <SessionScreen
        failed={status === 'setupFailed'}
        onRetry={retrySession}
        onSignOut={() => void signOutAndClear()}
      />
    );
  }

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
