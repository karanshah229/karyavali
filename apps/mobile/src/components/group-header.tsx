import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import {
  Pressable,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from 'react-native';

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
  /**
   * Leading element that is not a plain icon (Swimlanes: a person's avatar, a priority icon in
   * its colour, a tag dot). Used instead of `icon`.
   */
  leading?: React.ReactNode;
  /** `destructive`: Overdue (text and icons in `--destructive`; the icon carries the meaning). */
  tone?: 'default' | 'destructive';
  /**
   * `screen` (default): over a list, text 32 from the screen edge, on `--background` so it can
   * stick. `column`: inside a Board column (Swimlanes lane header): no screen gutter and no fill
   * (the column's own fill shows), text 12 in from the column's 8 padding, in line with the text
   * of the cards under it.
   */
  placement?: 'screen' | 'column';
  /**
   * Collapsible header: a button with a trailing chevron (down = open, right = folded). Leave out
   * for a plain heading.
   */
  onToggle?: () => void;
  expanded?: boolean;
  /**
   * A folding header that screen readers still announce as a heading, so they can jump from one
   * to the next (Swimlanes lanes, ux-spec 12A.12). Its label then says the state itself.
   */
  heading?: boolean;
  /** Long-press on a folding header (Swimlanes: "Collapse all lanes" / "Expand all lanes"). */
  onLongPress?: () => void;
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (e: AccessibilityActionEvent) => void;
  /** A text button before the chevron, a target of its own ("Select all" while selecting). */
  action?: { label: string; accessibilityLabel: string; onPress(): void; testID?: string } | null;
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
 * for List view, My Tasks, Search results, the Calendar agenda and the Swimlanes lanes.
 */
export function GroupHeader({
  title,
  count,
  icon,
  leading,
  tone = 'default',
  placement = 'screen',
  onToggle,
  expanded = true,
  heading,
  onLongPress,
  accessibilityActions,
  onAccessibilityAction,
  action,
  first,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: GroupHeaderProps) {
  const destructive = tone === 'destructive';
  const inColumn = placement === 'column';
  const text = count == null ? title : `${title} · ${formatNumber(count)}`;
  const chevron = (
    <Icon
      as={expanded ? ChevronDown : ChevronRight}
      size="md"
      scaleWithText
      className={destructive ? 'text-destructive' : 'text-muted-foreground'}
    />
  );
  const content = (
    <>
      {leading ??
        (icon ? (
          <Icon
            as={icon}
            size="sm"
            scaleWithText
            className={destructive ? 'text-destructive' : 'text-muted-foreground'}
          />
        ) : null)}
      <Text variant="section" className={cn('flex-1', destructive && 'text-destructive')}>
        {text}
      </Text>
      {onToggle && !action ? chevron : null}
    </>
  );
  const rowClass = cn(
    'min-h-12 flex-row items-center gap-2',
    inColumn ? 'pl-3' : 'pl-gutter',
    action ? 'min-w-0 flex-1' : inColumn ? 'pr-3' : 'pr-gutter',
  );
  const space = first ? 'pt-0' : inColumn ? 'pt-2' : 'pt-4';
  const header = (
    <>
      {onToggle ? (
        <Pressable
          testID={testID}
          onPress={onToggle}
          onLongPress={onLongPress}
          delayLongPress={onLongPress ? 300 : undefined}
          className={cn(rowClass, 'overflow-hidden rounded-control active:bg-accent')}
          android_ripple={{ borderless: false }}
          role={heading ? 'heading' : 'button'}
          accessibilityLabel={accessibilityLabel ?? text}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ expanded }}
          accessibilityActions={accessibilityActions}
          onAccessibilityAction={onAccessibilityAction}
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
    </>
  );
  return (
    <View className={cn(inColumn ? undefined : 'bg-background px-gutter', space)}>
      {action ? (
        <View className="flex-row items-center">
          {header}
          <Pressable
            testID={action.testID}
            onPress={action.onPress}
            role="button"
            accessibilityLabel={action.accessibilityLabel}
            className="min-h-12 min-w-12 justify-center rounded-control px-2 active:bg-accent"
          >
            <Text variant="subhead" className="font-semibold text-primary">
              {action.label}
            </Text>
          </Pressable>
          {onToggle ? (
            // The chevron still folds the group; screen readers use the header itself.
            <Pressable
              onPress={onToggle}
              className={cn('min-h-12 justify-center pl-1', inColumn ? 'pr-3' : 'pr-gutter')}
              role="button"
              accessibilityLabel={accessibilityLabel ?? text}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              {chevron}
            </Pressable>
          ) : null}
        </View>
      ) : (
        header
      )}
    </View>
  );
}
