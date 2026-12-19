import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Icon, ICON_SIZE, scaledIconSize } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

/**
 * Where the text column of a task-detail row starts, from the group's left edge: 16 padding + the
 * 20 leading icon (grown with the text size, as `scaleWithText` grows it) + 12 gap. The 48 circle
 * or checkbox column of subtask and checklist rows ends at 48 too. The inset hairline between rows
 * starts here (design-tokens §7.1, decision O2).
 */
export function useDetailTextInset(): number {
  const { fontScale } = useWindowDimensions();
  return 16 + scaledIconSize(ICON_SIZE.md, fontScale) + 12;
}

/** The fixed 48 leading column of subtask and checklist rows (circle, checkbox, "+"). */
export const LEADING_COLUMN = 48;

const HAIRLINE = { position: 'absolute', right: 0, height: StyleSheet.hairlineWidth } as const;
/** testID of the hairline, for tests. */
export const ROW_HAIRLINE_TEST_ID = 'row-hairline';

/**
 * The inset hairline of a task-detail group (O2): `--border`, from the row's text column to the
 * group's right edge, at the row's bottom edge (or top with `top`). Rows that are not last in their
 * group draw it; the row must not clip its children. Decorative, hidden from screen readers.
 * `inset` defaults to the text column after a `md` leading icon (`useDetailTextInset`).
 */
export function RowHairline({ inset, top }: { inset?: number; top?: boolean }) {
  const iconInset = useDetailTextInset();
  return (
    <View
      testID={ROW_HAIRLINE_TEST_ID}
      pointerEvents="none"
      className="bg-border"
      style={[HAIRLINE, top ? { top: 0 } : { bottom: 0 }, { left: inset ?? iconInset }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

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
 * Property row of task detail, in the shared row look (design-tokens §7.1, audit P11 / KD-10.11):
 * `--card` row in a `rounded-group` group, 16 padding, leading `md` icon in `--muted-foreground`
 * (an accent colour only when it means something: overdue, today, a priority), label · value, and
 * an inset hairline under every row but the last. At large text the value wraps under the label
 * (flex-wrap), per ux-spec §17 "property rows switch to label above value".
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
      className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2 active:bg-accent"
      android_ripple={readOnly ? undefined : { borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!readOnly }}
    >
      <Icon
        as={icon}
        size="md"
        scaleWithText
        className={iconClassName ?? 'text-muted-foreground'}
      />
      <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text>{label}</Text>
        <View className="shrink flex-row flex-wrap items-center justify-end gap-1.5">
          {children}
        </View>
      </View>
      {!readOnly && Platform.OS === 'ios' ? (
        <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
      ) : null}
      {last ? null : <RowHairline />}
    </Pressable>
  );
}

/**
 * A group of task-detail rows (properties, subtasks, checklist, relations, Add details): `--card`
 * fill, `rounded-group` 16, rows clipped to it (design-tokens §6 and §7.1).
 */
export const DETAIL_GROUP = 'overflow-hidden rounded-group bg-card';
