import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PressableLabel, Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type Option<T extends string> = { value: T; label: string; testID?: string };

type SegmentedControlProps<T extends string> = {
  options: readonly Option<NoInfer<T>>[];
  value: T;
  onChange(value: NoInfer<T>): void;
  accessibilityLabel: string;
  className?: string;
};

/**
 * Segmented control ("Board · List", status type). Each segment is a tab with selected state and a
 * 48 dp target (the track adds a 4 dp inset around it). Selection haptic on change (§14.2), always
 * with the visual change.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <View
      role="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn('flex-row rounded-lg bg-muted p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableLabel key={option.value}>
            <Pressable
              testID={option.testID}
              role="tab"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => {
                if (selected) return;
                void Haptics.selectionAsync?.();
                onChange(option.value);
              }}
              className={cn(
                'min-h-12 flex-1 items-center justify-center rounded-md px-3',
                selected && 'bg-card',
              )}
            >
              <Text
                variant="subhead"
                className={cn(
                  'text-center',
                  selected ? 'font-semibold text-foreground' : 'text-muted-foreground',
                )}
              >
                {option.label}
              </Text>
            </Pressable>
          </PressableLabel>
        );
      })}
    </View>
  );
}
