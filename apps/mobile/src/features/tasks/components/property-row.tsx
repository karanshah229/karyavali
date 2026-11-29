import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type Props = {
  icon: LucideIcon;
  iconClassName?: string;
  label: string;
  /** Value content (text or chips). */
  children: React.ReactNode;
  /** Full screen-reader label, e.g. "Due date: Friday, overdue". */
  accessibilityLabel: string;
  onPress?: () => void;
  readOnly?: boolean;
  testID?: string;
  last?: boolean;
};

/**
 * Property row of task detail (inset grouped): icon · label · value. At large text the value
 * wraps under the label (flex-wrap), per ux-spec §17 "property rows switch to label above value".
 */
export function PropertyRow({
  icon,
  iconClassName,
  label,
  children,
  accessibilityLabel,
  onPress,
  readOnly,
  testID,
  last,
}: Props) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={readOnly || !onPress}
      className={cn(
        'min-h-12 flex-row items-center gap-3 bg-card px-4 py-2 active:bg-accent',
        !last && 'border-b border-border',
      )}
      android_ripple={readOnly ? undefined : { borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!readOnly }}
    >
      <Icon as={icon} size={20} className={iconClassName ?? 'text-muted-foreground'} />
      <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text>{label}</Text>
        <View className="shrink flex-row flex-wrap items-center justify-end gap-1.5">
          {children}
        </View>
      </View>
      {!readOnly && Platform.OS === 'ios' ? (
        <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
      ) : null}
    </Pressable>
  );
}
