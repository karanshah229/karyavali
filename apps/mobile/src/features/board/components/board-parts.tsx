import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { BKS } from '@/features/bulk/rows';
import { useLayout } from '@/hooks/use-layout';
import { fmt, formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';

import { BS } from '../strings';

/**
 * What a project's Board and the Board of My Tasks (KD-68) have in common: the sizes of columns and
 * the parts of one. No drag code here.
 */

/** Space before the first column. */
export const BOARD_GUTTER = 16;
/** Space between columns, and between the cards of one. */
export const BOARD_GAP = 8;
const PEEK = 32;
const WIDE_COLUMN = 320;

/** The end of a column scrolls clear of the floating "+" (it sits over the columns' bottom). */
export const COLUMN_CONTENT = {
  gap: BOARD_GAP,
  paddingHorizontal: 8,
  paddingBottom: FAB_CLEARANCE,
  paddingTop: 4,
};

/** Column sizes: one per screen with a peek of the next, or several side by side. */
export function useBoardLayout() {
  const { fontScale } = useWindowDimensions();
  const { contentWidth: width, wide } = useLayout();
  const largeText = fontScale >= 1.3;
  // At accessibility text sizes: full width, no peek.
  // Wide web window: several columns side by side at a fixed width.
  const colW = wide
    ? WIDE_COLUMN
    : largeText
      ? width - BOARD_GUTTER * 2
      : width - BOARD_GUTTER - PEEK;
  return { width, wide, largeText, colW, interval: colW + BOARD_GAP };
}

/** Top of a column: "Name · n" like every group header (audit F15), in the larger title. */
export function ColumnHeader({
  title,
  count,
  leading,
  children,
}: {
  title: string;
  count: number;
  leading?: React.ReactNode;
  /** At the end: ⋯, "Select all" or an icon. */
  children?: React.ReactNode;
}) {
  return (
    <View className="min-h-12 flex-row items-center gap-2 pl-3 pr-1">
      {leading}
      <Text variant="headline" role="heading" className="flex-1" numberOfLines={2}>
        {title}
        <Text variant="headline" className="text-muted-foreground">
          {` · ${formatNumber(count)}`}
        </Text>
      </Text>
      {children}
    </View>
  );
}

/** "Select all" of one column, in the place of its ⋯ while selecting (KD-48). */
export function SelectAllIn({
  id,
  group,
  onPress,
}: {
  id: string;
  group: string;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={TestIds.bulk.selectAllIn(id)}
      onPress={onPress}
      role="button"
      accessibilityLabel={fmt(BKS.selectAllIn, { group })}
      className="min-h-12 min-w-12 justify-center rounded-control px-2 active:bg-accent"
    >
      <Text variant="subhead" className="font-semibold text-primary">
        {BKS.selectAll}
      </Text>
    </Pressable>
  );
}

/** "+ Add task" under the cards of a column. */
export function ColumnAddTask({
  testID,
  column,
  disabled,
  onPress,
}: {
  testID: string;
  /** The column's name, for screen readers. */
  column: string;
  disabled: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={fmt(BS.addTaskLabel, { status: column })}
      accessibilityState={{ disabled }}
      className={cn(
        'min-h-12 flex-row items-center gap-2 rounded-control px-2 active:bg-accent',
        disabled && 'opacity-40',
      )}
    >
      <Icon as={Plus} size="md" scaleWithText className="text-primary" />
      <Text className="flex-1 text-primary">{BS.addTask.replace('+ ', '')}</Text>
    </Pressable>
  );
}
