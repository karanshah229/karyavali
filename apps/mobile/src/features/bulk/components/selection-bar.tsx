import { CopyCheck, Ellipsis, ListFilter, X, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useStore } from 'zustand';

import { BAR_STACK_AT } from '@/components/search-filter-bar';
import { ActionSheet, type SheetActionSection } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt, formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';

import { BKS } from '../strings';

import type { Selection } from '../selection';

/** From this bar width the buttons have words and "Select all" is in the bar. */
export const BAR_WORDS_AT = 640;
/** With words, a third, fourth and fifth action fit from these widths (German is the longest). */
const BAR_THREE_AT = 800;
const BAR_FOUR_AT = 960;
const BAR_FIVE_AT = 1120;
/** Below this bar width: two actions, and no room for the number after "Filtered". */
const BAR_NARROW = 340;

/** How many actions are in the bar (RFC KD-48, "The bar"); the rest are in More. */
function placesFor(width: number, words: boolean, stacked: boolean): number {
  if (stacked) return 3;
  if (words)
    return width >= BAR_FIVE_AT ? 5 : width >= BAR_FOUR_AT ? 4 : width >= BAR_THREE_AT ? 3 : 2;
  return width >= BAR_NARROW ? 3 : 2;
}

export type BarAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  testID: string;
  onPress(): void;
  /** Gets a place in the bar only when the others leave one free. */
  later?: boolean;
  /** In More: before the others. */
  firstInMore?: boolean;
  /** In More: red. */
  destructive?: boolean;
  /** In More: another testID (the task menu's own). */
  menuTestID?: string;
};

type SelectionBarProps = {
  selection: Selection;
  count: number;
  /** What the ticked tasks allow, in the order of More: as many as fit are in the bar instead. */
  actions: readonly BarAction[];
  /** More: sections between "Select all" and the actions that have no place in the bar. */
  more?: readonly SheetActionSection[];
  /** More: its title (the count when missing) and the line at its end. */
  moreTitle?: string;
  footnote?: string;
  /** A filter or search is on: how many tasks it shows, of how many. */
  filter?: { shown: number; total: number } | null;
  className?: string;
};

/**
 * The look of every selection bar (KD-48, ux-spec 9.9a): × · "3 selected" and the filter that is
 * still on · actions · More. As high as `SearchFilterBar`, whose place it takes; at large text the
 * actions go on a second line, as the search row's buttons do.
 */
export function SelectionBar({
  selection,
  count,
  actions,
  more = [],
  moreTitle,
  footnote,
  filter,
  className,
}: SelectionBarProps) {
  const stacked = useWindowDimensions().fontScale >= BAR_STACK_AT;
  const [width, setWidth] = React.useState(0);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const shownCount = useStore(selection.store, (s) => s.shownCount);
  const words = !stacked && width >= BAR_WORDS_AT;

  const selected = fmt(BKS.selected, { n: formatNumber(count) });
  const filterText = !filter
    ? null
    : words
      ? fmt(BKS.filteredOf, { n: formatNumber(filter.shown), m: formatNumber(filter.total) })
      : width > 0 && width < BAR_NARROW
        ? BKS.filtered
        : fmt(BKS.filteredN, { n: formatNumber(filter.shown) });

  const none = count === 0;
  const inBar = [...actions.filter((a) => !a.later), ...actions.filter((a) => a.later)].slice(
    0,
    placesFor(width, words, stacked),
  );
  const sections: SheetActionSection[] = [
    {
      actions: words
        ? []
        : [
            {
              key: 'select-all',
              label: fmt(BKS.selectAllShown, { n: formatNumber(shownCount) }),
              icon: CopyCheck,
              testID: TestIds.bulk.selectAll,
              onPress: selection.selectAll,
            },
          ],
    },
    ...more,
    {
      actions: none
        ? []
        : actions
            .filter((a) => !inBar.includes(a))
            .sort((a, b) => Number(!!b.firstInMore) - Number(!!a.firstInMore))
            .map(({ menuTestID, firstInMore: _first, ...a }) => ({
              ...a,
              testID: menuTestID ?? a.testID,
            })),
    },
  ].filter((s) => s.actions.length > 0);

  const buttons = (
    <>
      {inBar.map((a) => (
        <BarButton key={a.key} action={a} words={words} stacked={stacked} disabled={none} />
      ))}
      {sections.length > 0 || footnote ? (
        <BarButton
          action={{
            label: BKS.more,
            icon: Ellipsis,
            testID: TestIds.bulk.more,
            onPress: () => setMoreOpen(true),
          }}
          spoken={BKS.moreLabel}
          words={words}
          stacked={stacked}
        />
      ) : null}
    </>
  );

  return (
    <View
      testID={TestIds.bulk.bar}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className={className}
    >
      <View className="min-h-12 flex-row items-center rounded-control border border-primary bg-primary-tint pr-0.5">
        <Pressable
          testID={TestIds.bulk.stop}
          onPress={selection.stop}
          role="button"
          accessibilityLabel={BKS.stop}
          className="-my-px size-12 items-center justify-center rounded-control active:bg-accent"
        >
          <Icon as={X} size="md" className="text-foreground" />
        </Pressable>
        <View
          className="min-w-0 flex-1"
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={[selected, filterText].filter(Boolean).join(', ')}
        >
          <Text
            testID={TestIds.bulk.count}
            variant="subhead"
            numberOfLines={1}
            className="font-semibold"
          >
            {selected}
          </Text>
          {filterText ? (
            <View className="flex-row items-center gap-1">
              <Icon as={ListFilter} size="sm" scaleWithText className="text-muted-foreground" />
              <Text
                testID={TestIds.bulk.filtered}
                variant="caption"
                numberOfLines={1}
                className="shrink text-muted-foreground"
              >
                {filterText}
              </Text>
            </View>
          ) : null}
        </View>
        {words ? (
          <Pressable
            testID={TestIds.bulk.selectAll}
            onPress={selection.selectAll}
            role="button"
            className="-my-px min-h-12 justify-center rounded-control px-3 active:bg-accent"
          >
            <Text variant="subhead" className="font-semibold text-primary">
              {fmt(BKS.selectAllN, { n: formatNumber(shownCount) })}
            </Text>
          </Pressable>
        ) : null}
        {stacked ? null : buttons}
      </View>
      {stacked ? <View className="mt-2 flex-row justify-end gap-2">{buttons}</View> : null}

      <ActionSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={moreTitle ?? selected}
        testID={TestIds.bulk.moreSheet}
        sections={sections}
        footnote={footnote}
      />
    </View>
  );
}

function BarButton({
  action,
  spoken,
  words,
  stacked,
  disabled,
}: {
  action: Pick<BarAction, 'label' | 'icon' | 'testID' | 'onPress'>;
  /** Longer spoken label where the word alone says too little. */
  spoken?: string;
  words: boolean;
  stacked: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={action.testID}
      onPress={action.onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={spoken ?? action.label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn(
        'h-12 min-w-12 flex-row items-center justify-center gap-2 rounded-control active:bg-accent',
        stacked ? 'border border-primary bg-primary-tint' : '-my-px',
        words && 'px-3',
        disabled && 'opacity-40',
      )}
    >
      <Icon as={action.icon} size="md" className="text-foreground" />
      {words ? (
        <Text variant="subhead" className="font-semibold">
          {action.label}
        </Text>
      ) : null}
    </Pressable>
  );
}
