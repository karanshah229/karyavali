import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/** A labelled switch row (48 dp, whole row toggles), as in T16. */
export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  testID,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange(next: boolean): void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={() => onChange(!value)}
      role="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      className={cn(
        'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3',
        disabled && 'opacity-50',
      )}
    >
      <View className="flex-1 gap-0.5">
        <Text>{label}</Text>
        {hint ? <Text variant="muted">{hint}</Text> : null}
      </View>
      <Switch
        checked={value}
        onCheckedChange={onChange}
        disabled={disabled}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

/** A thin determinate progress bar (P11 status row, P13 step 7). */
export function ProgressBar({ value, testID }: { value: number; testID?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      testID={testID}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View className="h-full rounded-full bg-primary" style={{ width: `${pct * 100}%` }} />
    </View>
  );
}

/** Header bar text button (Cancel / Close / Next) for sheets and wizard steps. */
export function NavButton({
  label,
  onPress,
  testID,
  disabled,
  bold,
}: {
  label: string;
  onPress(): void;
  testID?: string;
  disabled?: boolean;
  bold?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn('min-h-12 min-w-16 justify-center px-2', disabled && 'opacity-40')}
    >
      <Text className={cn('text-primary', bold && 'font-semibold')}>{label}</Text>
    </Pressable>
  );
}
