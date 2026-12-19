import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';

export type GroupHeaderProps = {
  title: string;
  /** Shown as "Name · n". Leave out for a header without a count. */
  count?: number;
  /** Leading icon: Overdue (`CircleAlert`), a task-only project (`UserRound`), a priority. */
  icon?: LucideIcon;
  /** `destructive`: Overdue (text and icons in `--destructive`; the icon carries the meaning). */
  tone?: 'default' | 'destructive';
  /**
   * Collapsible header: a button with a trailing chevron (down = open, right = folded). Leave out
   * for a plain heading.
   */
  onToggle?: () => void;
  expanded?: boolean;
  /** The first header under the toolbar: no space above it (the toolbar's own 8 is enough). */
  first?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
};

/**
 * Header of a group of rows (design-tokens §7.1, audit F15): `section` text "NAME · n" at 32
 * from the screen edge, in line with the row content of the group under it; optional leading
 * icon; a trailing chevron when it folds. 48 high, on `--background` so it can stick. One style
 * for List view, My Tasks and Search results (and, later, Board, Swimlanes and Calendar).
 */
export function GroupHeader({
  title,
  count,
  icon,
  tone = 'default',
  onToggle,
  expanded = true,
  first,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: GroupHeaderProps) {
  const destructive = tone === 'destructive';
  const text = count == null ? title : `${title} · ${formatNumber(count)}`;
  const content = (
    <>
      {icon ? (
        <Icon
          as={icon}
          size="sm"
          scaleWithText
          className={destructive ? 'text-destructive' : 'text-muted-foreground'}
        />
      ) : null}
      <Text variant="section" className={cn('flex-1', destructive && 'text-destructive')}>
        {text}
      </Text>
      {onToggle ? (
        <Icon
          as={expanded ? ChevronDown : ChevronRight}
          size="md"
          scaleWithText
          className={destructive ? 'text-destructive' : 'text-muted-foreground'}
        />
      ) : null}
    </>
  );
  const rowClass = 'min-h-12 flex-row items-center gap-2 px-gutter';
  return (
    <View className={cn('bg-background px-gutter', first ? 'pt-0' : 'pt-4')}>
      {onToggle ? (
        <Pressable
          testID={testID}
          onPress={onToggle}
          className={cn(rowClass, 'overflow-hidden rounded-control active:bg-accent')}
          android_ripple={{ borderless: false }}
          role="button"
          accessibilityLabel={accessibilityLabel ?? text}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ expanded }}
        >
          {content}
        </Pressable>
      ) : (
        <View
          testID={testID}
          className={rowClass}
          accessible
          role="heading"
          accessibilityLabel={accessibilityLabel ?? text}
        >
          {content}
        </View>
      )}
    </View>
  );
}
