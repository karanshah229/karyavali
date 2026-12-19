import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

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
 * From this font scale up, segments size by their label instead of equally: each keeps its label's
 * one-line width (never shrinks), the row wraps onto more lines when they don't fit, and segments
 * grow to fill each line. A label only wraps (between words) when it alone is wider than the row.
 */
export function segmentFillsByContent(fontScale: number): boolean {
  return Number.isFinite(fontScale) && fontScale >= 1.3;
}

/**
 * Segmented control ("Board · List", status type). Each segment is a tab with selected state and a
 * 48 dp target (the track adds a 4 dp inset around it). Selection haptic on change (§14.2), always
 * with the visual change.
 *
 * Selected state (KD-10.9, audit P5): the selected segment sits one step above the `--muted`
 * track: `--segment-selected` (white with a soft shadow in light, a lighter grey and no shadow in
 * dark, never darker than the track), plus a semibold `--foreground` label against the others'
 * `--muted-foreground`, so it never relies on the fill alone. Track and segments both use
 * `rounded-control` (12): concentric corners would need 8, which is off the radius scale.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: SegmentedControlProps<T>) {
  const { fontScale } = useWindowDimensions();
  return (
    <View
      role="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'flex-row rounded-control bg-muted p-1',
        segmentFillsByContent(fontScale) && 'flex-wrap',
        className,
      )}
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
                'min-h-12 items-center justify-center rounded-control',
                // Large text: no shrinking, so a short word ("Done", "Blocks") never breaks
                // mid-word; the row wraps instead (J7, T12).
                segmentFillsByContent(fontScale) ? 'shrink-0 grow basis-auto px-3' : 'flex-1 px-3',
                selected && 'bg-segment-selected shadow-sm shadow-black/10 dark:shadow-none',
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
