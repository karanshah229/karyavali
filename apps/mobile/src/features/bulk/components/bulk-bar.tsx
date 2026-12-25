import {
  ArrowRight,
  CircleCheck,
  CopyCheck,
  Ellipsis,
  ListFilter,
  RotateCcw,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useStore } from 'zustand';

import { BAR_STACK_AT } from '@/components/search-filter-bar';
import {
  ActionSheet,
  type SheetAction,
  type SheetActionSection,
} from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { fmt, formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';

import { useBulkActions, type SingleTaskActions } from '../hooks/use-bulk-actions';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

/** From this bar width the buttons have words and "Select all" is in the bar. */
export const BAR_WORDS_AT = 640;
/** Below this bar width there is no room for the number after "Filtered". */
const BAR_NARROW = 340;

/** The task menu's actions in More, by section (RFC order); the bar has the others. */
const MORE_SECTIONS: readonly (readonly string[])[] = [
  ['open', 'original'],
  ['pin', 'up', 'down'],
  ['archive', 'remove', 'delete'],
];

export type BulkBarProps = {
  selection: Selection;
  /** The task behind a key, with its project and my role there. */
  itemOf(key: string): BulkTask | null;
  /** Every task this phone has of a project (for the place in the new Status). */
  tasksIn(projectId: string): readonly TaskDoc[];
  single: SingleTaskActions;
  /** The task's own menu: what is not a bulk action yet is in More while one task is ticked. */
  menuFor(task: TaskDoc): SheetAction[];
  /** A filter or search is on: how many tasks it shows, of how many. */
  filter: { shown: number; total: number } | null;
  className?: string;
};

/**
 * The selection bar (KD-48, ux-spec 9.9a): it takes the place of `SearchFilterBar` at the same
 * height while selecting. × · "3 selected" and the filter that is still on · actions · More. At
 * large text the actions go on a second line, as the search row's buttons do.
 */
export function BulkBar({
  selection,
  itemOf,
  tasksIn,
  single,
  menuFor,
  filter,
  className,
}: BulkBarProps) {
  const stacked = useWindowDimensions().fontScale >= BAR_STACK_AT;
  const [width, setWidth] = React.useState(0);
  const [sheet, setSheet] = React.useState<'more' | 'status' | null>(null);
  const shownCount = useStore(selection.store, (s) => s.shownCount);
  const bulk = useBulkActions({ selection, itemOf, tasksIn, single });
  const words = !stacked && width >= BAR_WORDS_AT;

  const selected = fmt(BKS.selected, { n: formatNumber(bulk.count) });
  const filterText = !filter
    ? null
    : words
      ? fmt(BKS.filteredOf, { n: formatNumber(filter.shown), m: formatNumber(filter.total) })
      : width > 0 && width < BAR_NARROW
        ? BKS.filtered
        : fmt(BKS.filteredN, { n: formatNumber(filter.shown) });

  const none = bulk.count === 0;
  const actions: (BarAction & { shown: boolean })[] = [
    {
      key: 'complete',
      shown: none || bulk.allowed.complete,
      label: BKS[bulk.kind],
      icon: bulk.kind === 'reopen' ? RotateCcw : CircleCheck,
      testID: TestIds.bulk.complete,
      onPress: bulk.complete,
    },
    {
      key: 'status',
      shown: none || bulk.allowed.status,
      label: BKS.changeStatus,
      icon: ArrowRight,
      testID: TestIds.bulk.changeStatus,
      onPress: () => setSheet('status'),
    },
  ];

  const menu = bulk.only ? menuFor(bulk.only.task) : [];
  const more: SheetActionSection[] = [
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
    ...MORE_SECTIONS.map((keys) => ({
      actions: keys
        .map((key) => menu.find((a) => a.key === key))
        .filter((a): a is SheetAction => !!a),
    })),
  ].filter((s) => s.actions.length > 0);

  const buttons = (
    <>
      {actions
        .filter((a) => a.shown)
        .map((a) => (
          <BarButton key={a.key} action={a} words={words} stacked={stacked} disabled={none} />
        ))}
      {more.length > 0 || bulk.allowed.mixed ? (
        <BarButton
          action={{
            key: 'more',
            label: BKS.more,
            spoken: BKS.moreLabel,
            icon: Ellipsis,
            testID: TestIds.bulk.more,
            onPress: () => setSheet('more'),
          }}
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
        open={sheet === 'more'}
        onClose={() => setSheet(null)}
        title={bulk.only ? bulk.only.task.title : selected}
        testID={TestIds.bulk.moreSheet}
        sections={more}
        footnote={bulk.allowed.mixed ? BKS.oneProject : undefined}
      />
      <ActionSheet
        open={sheet === 'status'}
        onClose={() => setSheet(null)}
        title={BKS.changeStatus}
        testID={TestIds.bulk.statusSheet}
        actions={bulk.statuses.map((c) => ({
          key: c.id,
          label: c.name,
          checked: c.id === bulk.current,
          testID: TestIds.taskMenu.status(c.id),
          onPress: () => bulk.changeStatus(c.id),
        }))}
      />
      {bulk.element}
    </View>
  );
}

type BarAction = {
  key: string;
  label: string;
  /** Longer spoken label where the word alone says too little. */
  spoken?: string;
  icon: LucideIcon;
  testID: string;
  onPress(): void;
};

function BarButton({
  action,
  words,
  stacked,
  disabled,
}: {
  action: BarAction;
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
      accessibilityLabel={action.spoken ?? action.label}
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
