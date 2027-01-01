import * as React from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';

import { fmt } from '@/i18n';

import { spokenTime } from '../domain/voice-time';
import { VS } from '../strings';

const STEP_MS = 5000;
const KNOB = 14;

type Props = {
  testID?: string;
  ms: number;
  lengthMs: number;
  onSeek(ms: number): void;
  /** Space, as on the play button. */
  onToggle(): void;
};

/** Where a voice note is: tap or drag; 5 seconds at a time with TalkBack or the arrow keys. */
export function PositionBar({ testID, ms, lengthMs, onSeek, onToggle }: Props) {
  const [width, setWidth] = React.useState(0);
  const [dragged, setDragged] = React.useState<number | null>(null);
  const limit = (value: number) => Math.min(lengthMs, Math.max(0, value));
  const shown = limit(dragged ?? ms);
  const part = lengthMs > 0 ? shown / lengthMs : 0;

  const at = (e: GestureResponderEvent) =>
    limit(((e.nativeEvent.locationX - KNOB / 2) / Math.max(1, width - KNOB)) * lengthMs);
  const step = (by: number) => onSeek(limit(ms + by));
  const keys =
    Platform.OS === 'web'
      ? {
          tabIndex: 0 as const,
          onKeyDown: (e: { nativeEvent: { key: string }; preventDefault(): void }) => {
            const { key } = e.nativeEvent;
            const act: Record<string, () => void> = {
              ArrowLeft: () => step(-STEP_MS),
              ArrowDown: () => step(-STEP_MS),
              ArrowRight: () => step(STEP_MS),
              ArrowUp: () => step(STEP_MS),
              Home: () => onSeek(0),
              End: () => onSeek(lengthMs),
              ' ': onToggle,
            };
            if (!act[key]) return;
            e.preventDefault();
            act[key]?.();
          },
        }
      : null;

  return (
    <View
      testID={testID}
      accessible
      role="slider"
      aria-label={VS.play.position}
      aria-valuemin={0}
      aria-valuemax={Math.round(lengthMs / 1000)}
      aria-valuenow={Math.round(shown / 1000)}
      aria-valuetext={fmt(VS.time.of, { at: spokenTime(shown), length: spokenTime(lengthMs) })}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        step(e.nativeEvent.actionName === 'increment' ? STEP_MS : -STEP_MS)
      }
      {...keys}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => setDragged(at(e))}
      onResponderMove={(e) => setDragged(at(e))}
      onResponderRelease={(e) => {
        setDragged(null);
        onSeek(at(e));
      }}
      // The page is being scrolled.
      onResponderTerminate={() => setDragged(null)}
      className="h-8 justify-center self-stretch"
    >
      <View className="h-1 rounded-full bg-input" pointerEvents="none">
        <View className="h-1 rounded-full bg-primary" style={{ width: `${part * 100}%` }} />
      </View>
      <View
        pointerEvents="none"
        className="absolute rounded-full bg-primary"
        style={{ width: KNOB, height: KNOB, left: part * Math.max(0, width - KNOB) }}
      />
    </View>
  );
}
