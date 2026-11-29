import { DarkTheme, DefaultTheme, type Theme } from 'expo-router/react-navigation';

import { colors, type ColorScheme } from './tokens';

/** React Navigation theme built from the tokens (headers, tab bar, screen backgrounds). */
export const NAV_THEME: Record<ColorScheme, Theme> = {
  light: {
    ...DefaultTheme,
    colors: {
      background: colors.light.background,
      border: colors.light.border,
      card: colors.light.card,
      notification: colors.light.destructive,
      primary: colors.light.primary,
      text: colors.light.foreground,
    },
  },
  dark: {
    ...DarkTheme,
    colors: {
      background: colors.dark.background,
      border: colors.dark.border,
      card: colors.dark.card,
      notification: colors.dark.destructive,
      primary: colors.dark.primary,
      text: colors.dark.foreground,
    },
  },
};
