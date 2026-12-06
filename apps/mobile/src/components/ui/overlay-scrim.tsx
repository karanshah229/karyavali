import * as React from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { overlay } from '@/theme/tokens';

/** Fade-in of the dim layer behind an alert or dialog. */
export const SCRIM_FADE_MS = 200;

/**
 * Dim layer behind an alert or dialog (native only). Only this layer fades in: the dialog is drawn
 * on top of it at full opacity.
 *
 * The overlay used to fade in as a whole with a Reanimated `entering` layout animation. On the
 * emulator that animation sometimes never ran, so the alert was mounted but stayed at opacity 0:
 * invisible, yet still catching every touch ("Delete this task?", "Archive project", "Complete
 * while blocked?" never showed; no error). If this fade ever stalls, only the dimming is missing.
 */
export function OverlayScrim() {
  const { colorScheme } = useColorScheme();
  const opacity = useSharedValue(0);
  React.useEffect(() => {
    opacity.set(withTiming(1, { duration: SCRIM_FADE_MS, reduceMotion: ReduceMotion.System }));
  }, [opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: overlay[colorScheme] }, fade]}
    />
  );
}
