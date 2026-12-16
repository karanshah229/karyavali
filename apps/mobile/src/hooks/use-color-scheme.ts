import {
  colorScheme as nwColorScheme,
  useColorScheme as useNativewindColorScheme,
} from 'nativewind';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useThemeStore, type ThemePreference } from '@/stores/theme';
import { colors, type ColorScheme, type Palette } from '@/theme/tokens';

/**
 * The effective colour scheme (follows the system unless the user picked Light or Dark) and the
 * matching token palette, for places NativeWind classes cannot reach (icon `color` props,
 * navigation theme, bottom sheet backgrounds, status bar).
 */
export function useColorScheme(): {
  colorScheme: ColorScheme;
  isDark: boolean;
  colors: Palette;
  preference: ThemePreference;
  setPreference(preference: ThemePreference): void;
} {
  const { colorScheme } = useNativewindColorScheme();
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);
  const scheme: ColorScheme = colorScheme === 'dark' ? 'dark' : 'light';
  return {
    colorScheme: scheme,
    isDark: scheme === 'dark',
    colors: colors[scheme],
    preference,
    setPreference,
  };
}

/** Applies the stored preference to NativeWind. Mount once, in the root layout. */
export function useApplyTheme() {
  const preference = useThemeStore((s) => s.preference);
  useEffect(() => {
    nwColorScheme.set(preference);
  }, [preference]);
  // Web: NativeWind leaves the `dark` class alone while following the system, so set it here.
  const { isDark } = useColorScheme();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }, [isDark]);
}
