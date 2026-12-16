import { Stack } from 'expo-router';
import * as React from 'react';
import { Platform } from 'react-native';

import { renderHeaderTitle } from '@/components/navigation/header-title';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { titledScreenLayout } from '@/hooks/use-document-title';
import { useLayout } from '@/hooks/use-layout';

/** Wide web windows: lists and project views use all the space; every other page stays readable. */
const FULL_WIDTH = new Set(['index', 'projects', 'search', 'inbox', 'project/[projectId]/index']);
const READABLE = { width: '100%', maxWidth: 800, alignSelf: 'center' } as const;

/**
 * Native stack used inside each tab (ux-spec §9.7): large title on iOS, Material top app bar on
 * Android. Settings is a tab (D3), so tab roots have no avatar button. Screens pushed inside a tab
 * (project, settings pages) get a normal header with Back.
 */
export function TabStack({ children }: { children?: React.ReactNode }) {
  const { colors } = useColorScheme();
  const { wide } = useLayout();
  return (
    <Stack
      screenLayout={titledScreenLayout}
      screenOptions={({ route }) => ({
        headerLargeTitleEnabled: Platform.OS === 'ios',
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerLargeStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.foreground },
        headerTitle: renderHeaderTitle,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: [
          { backgroundColor: colors.background },
          wide && !FULL_WIDTH.has(route.name) ? READABLE : null,
        ],
      })}
    >
      {children}
    </Stack>
  );
}

/** Options for a tab's root screen: its title. */
export function tabRootOptions(title: string) {
  return { title };
}
