import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const VALUE_STYLE = { maxWidth: '50%', flexShrink: 1, textAlign: 'right' } as const;
/** Font scale from which the value moves under the title (as elsewhere in the app). */
export const STACK_AT = 1.3;

type ListRowProps = {
  title: string;
  subtitle?: string | null;
  /** Trailing value text ("System"). */
  value?: string | null;
  icon?: LucideIcon;
  onPress?: () => void;
  /** Navigation rows get a chevron on iOS (ux-spec §15). */
  navigates?: boolean;
  selected?: boolean;
  destructive?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  trailing?: React.ReactNode;
  className?: string;
};

/**
 * Settings-style row: 48 dp minimum, wraps at large text sizes, one accessible element with role
 * button (or radio when `selected` is defined).
 */
export function ListRow({
  title,
  subtitle,
  value,
  icon,
  onPress,
  navigates,
  selected,
  destructive,
  testID,
  accessibilityLabel,
  trailing,
  className,
}: ListRowProps) {
  const label = accessibilityLabel ?? [title, subtitle, value].filter((part) => !!part).join(', ');
  // Large text: the value goes under the title so neither is squeezed ("Default completion").
  const stacked = useWindowDimensions().fontScale >= STACK_AT;
  const content = (
    <>
      {icon ? (
        <Icon as={icon} size={22} className={destructive ? 'text-destructive' : 'text-primary'} />
      ) : null}
      <View className="flex-1 gap-0.5">
        <Text className={cn(destructive && 'text-destructive')}>{title}</Text>
        {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
        {value && stacked ? <Text variant="muted">{value}</Text> : null}
      </View>
      {value && !stacked ? (
        // At most half the row, wrapping, so a long value ("Anyone completes" at 200% text)
        // never squeezes the title to a letter per line.
        <Text variant="muted" style={VALUE_STYLE}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {navigates && Platform.OS === 'ios' ? (
        <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
      ) : null}
    </>
  );
  const rowClass = cn('min-h-12 flex-row items-center gap-3 bg-card px-4 py-3', className);
  if (!onPress) {
    return (
      <View testID={testID} className={rowClass} accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  const isRadio = selected !== undefined;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      className={cn(rowClass, 'active:bg-accent')}
      android_ripple={{ borderless: false }}
      accessibilityRole={isRadio ? 'radio' : 'button'}
      accessibilityState={isRadio ? { checked: selected, selected } : undefined}
      accessibilityLabel={label}
    >
      {content}
    </Pressable>
  );
}

/** Rounded group of rows with an optional uppercase header (iOS inset grouped style). */
export function ListSection({
  header,
  children,
  footer,
}: {
  header?: string;
  children: React.ReactNode;
  footer?: string;
}) {
  return (
    <View className="gap-2">
      {header ? (
        <Text variant="section" role="heading" className="px-4">
          {header}
        </Text>
      ) : null}
      <View className="overflow-hidden rounded-xl">{children}</View>
      {footer ? (
        <Text variant="footnote" className="px-4 text-muted-foreground">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}
