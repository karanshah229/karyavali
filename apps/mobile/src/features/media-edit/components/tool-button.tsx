import * as React from 'react';
import { Pressable, ScrollView } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react-native';

/** Icon with its name below. `selected` is only for tools that stay on. */
export function ToolButton({
  icon,
  label,
  onPress,
  disabled = false,
  selected,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  onPress(): void;
  disabled?: boolean;
  selected?: boolean;
  testID: string;
}) {
  const tone = selected ? 'text-primary' : 'text-foreground';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className={cn(
        'min-h-14 min-w-20 items-center justify-center gap-1 rounded-control px-3 py-1 active:bg-accent',
        selected && 'bg-primary-tint',
        disabled && 'opacity-40',
      )}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}
    >
      <Icon as={icon} size="md" className={tone} />
      <Text variant="footnote" className={tone}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A row of tools that scrolls sideways when it doesn't fit (200% text, small phones). */
export function ToolRow({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ flexGrow: 1, alignItems: 'center', gap: 8, paddingHorizontal: 8 }}
      accessibilityLabel={label}
    >
      {children}
    </ScrollView>
  );
}

/** 48 dp round button of the bars. */
export function BarButton({
  icon,
  label,
  onPress,
  disabled = false,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  onPress(): void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full active:bg-accent',
        disabled && 'opacity-40',
      )}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Icon as={icon} size="lg" />
    </Pressable>
  );
}
