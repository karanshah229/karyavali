import * as React from 'react';
import { StyleSheet, View } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuthStore } from '@/stores/auth';

import { shouldShowIntro } from '../domain/intro';
import { useIntroStore } from '../stores/intro';

/**
 * Hides the tab shell while a new sign-up's O6 Intro is still to come (D18). The intro is pushed
 * once the shell has landed on its entry tab and fades in, so without this My Tasks showed for a
 * moment between "Your profile" and the first card. The intro itself sits above the tabs and is
 * not covered; a replay from Settings is not pending, so it never shows the cover.
 */
export function IntroShellCover() {
  const { colors } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);
  const pending = useIntroStore((s) => shouldShowIntro(s, pid));
  if (!pending) return null;
  return (
    <View
      testID={TestIds.tabs.introCover}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    />
  );
}
