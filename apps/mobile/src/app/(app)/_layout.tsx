import { Stack } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { MainLandmark } from '@/components/main-landmark';
import { UpdateReadyHost } from '@/features/app-update';
import { BulkJobsHost } from '@/features/bulk';
import { PrimingSheetHost } from '@/features/notifications';
import { NumberChangedHost } from '@/features/number-change';
import { SetupScreen, useSetup } from '@/features/onboarding';
import { useLaunch } from '@/features/session/launch';
import { useSignedInEffects } from '@/features/session/use-signed-in-effects';
import { useTabMemory } from '@/features/session/use-tab-memory';
import { DefaultProjectHost } from '@/features/tasks/components/default-project-host';
import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = { initialRouteName: '(tabs)' };

/**
 * Signed-in area. O6 First-time setup takes the place of the whole app until it is answered, so
 * nothing in the app can ask for a permission before its slide; the page the person was heading for
 * opens after it.
 */
export default function AppLayout() {
  const { step, ready } = useSetup();
  const setupShown = step !== null && ready;
  React.useEffect(() => {
    if (setupShown) useLaunch.getState().setFirstScreenReady();
  }, [setupShown]);
  if (!step) return <Shell />;
  return (
    <MainLandmark>
      {ready ? <SetupScreen step={step} /> : <View className="flex-1 bg-background" />}
    </MainLandmark>
  );
}

/** The tab shell (Settings is a tab, D3) plus task detail over it. */
function Shell() {
  // Opens the last-used tab (My Tasks the first time) and remembers tab switches (ux-spec S1).
  const open = useTabMemory();
  return open ? <ShellScreens /> : <View className="flex-1 bg-background" />;
}

function ShellScreens() {
  const { colors } = useColorScheme();
  useSignedInEffects();
  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        {/* Task detail, new task (D7/D8) and History, pushed over the tabs (tab bar hidden). */}
        <Stack.Screen name="project" />
      </Stack>
      {/* M2b: notification priming card (F6) and P8 Number changed (F9). */}
      <PrimingSheetHost />
      <NumberChangedHost />
      {/* KD-62: how far the server is with moving many tasks, on every screen. */}
      <BulkJobsHost />
      {/* KD-67: a critical over-the-air update is downloaded. */}
      <UpdateReadyHost />
      {/* KD-101: knows the Default project before New task opens. */}
      <DefaultProjectHost />
    </>
  );
}
