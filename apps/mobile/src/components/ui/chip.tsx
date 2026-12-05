import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { PressableLabel, Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react-native';

type ChipProps = {
  label: string;
  icon?: LucideIcon;
  /** Toggle chips: selected state (role button + selected for screen readers). */
  selected?: boolean;
  /** Small count badge after the label ("Filter 2"). */
  badge?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  /** Trailing element (clear "×" button lives outside so it is its own target). */
  trailing?: React.ReactNode;
  className?: string;
  disabled?: boolean;
};

/**
 * Filter / quick-add chip (ux-spec §9, J3, T2). 36 dp visual, hit slop to 48 dp (§17). Selected
 * state is shown by fill + check-free border change + bold label, never colour alone (the label
 * weight changes and screen readers get "selected").
 */
export function Chip({
  label,
  icon,
  selected,
  badge,
  onPress,
  onLongPress,
  testID,
  accessibilityLabel,
  trailing,
  className,
  disabled,
}: ChipProps) {
  const a11yLabel = accessibilityLabel ?? (badge ? `${label}, ${badge} active` : label);
  return (
    <View className={cn('flex-row items-center', className)}>
      <PressableLabel>
        <Pressable
          testID={testID}
          onPress={onPress}
          onLongPress={onLongPress}
          disabled={disabled}
          hitSlop={6}
          role="button"
          accessibilityLabel={a11yLabel}
          accessibilityState={{ selected: !!selected, disabled: !!disabled }}
          className={cn(
            'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3 py-1 active:opacity-80',
            selected ? 'border-primary bg-primary-tint' : 'border-input bg-card',
            disabled && 'opacity-40',
          )}
        >
          {icon ? (
            <Icon
              as={icon}
              size={16}
              scaleWithText
              className={selected ? 'text-primary' : 'text-muted-foreground'}
            />
          ) : null}
          <Text
            variant="subhead"
            className={cn(selected ? 'font-semibold text-primary' : 'text-foreground')}
          >
            {label}
          </Text>
          {badge ? (
            <View className="min-w-5 items-center rounded-full bg-primary px-1.5">
              <Text variant="caption" className="font-semibold text-primary-foreground">
                {badge}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </PressableLabel>
      {trailing}
    </View>
  );
}
