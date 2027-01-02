import * as React from 'react';
import { View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

import { BAR_COUNT } from '../domain/levels';

const HEIGHT = 48;
const LOWEST = 4;

/** How loud the last 4 seconds were. Only to look at: the time and the word say the rest. */
export function LevelBars({ levels, moving }: { levels: readonly number[]; moving: boolean }) {
  const { colors } = useColorScheme();
  const empty = BAR_COUNT - levels.length;
  return (
    <View
      className="flex-row items-center justify-center gap-[3px] self-stretch"
      style={{ height: HEIGHT }}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <View
          key={i}
          className="max-w-1 flex-1 rounded-full"
          style={{
            height: LOWEST + (HEIGHT - LOWEST) * (levels[i - empty] ?? 0),
            backgroundColor: moving ? colors.destructive : colors.mutedForeground,
          }}
        />
      ))}
    </View>
  );
}
