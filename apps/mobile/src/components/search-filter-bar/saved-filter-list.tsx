import { Bookmark, ChevronDown, ChevronUp, Ellipsis, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { BAR_STACK_AT } from './search-filter-bar';
import { SFB } from './strings';

export type SavedFilterItem = { id: string; name: string };

export type SavedFilterListTestIDs = {
  item(id: string): string;
  moveUp(id: string): string;
  moveDown(id: string): string;
  more(id: string): string;
};

/** Default testIDs: `saved-filter.item-{id}`, `.up-{id}`, `.down-{id}`, `.more-{id}`. */
export const SAVED_FILTER_LIST_TEST_IDS: SavedFilterListTestIDs = {
  item: TestIds.searchFilterBar.savedItem,
  moveUp: TestIds.searchFilterBar.savedUp,
  moveDown: TestIds.searchFilterBar.savedDown,
  more: TestIds.searchFilterBar.savedMore,
};

export type SavedFilterListProps = {
  /** The place's saved filters in display order (shared `filtersForPlace`). */
  items: readonly SavedFilterItem[];
  /** The one on screen, or null. */
  activeId: string | null;
  /** Tap on a filter that is not on: apply it. */
  onApply(id: string): void;
  /** Tap on the filter that is on: clear it (back to the default view) (F-5e). */
  onClear(id: string): void;
  /** Move up / Move down (F-5d). */
  onMove(id: string, direction: 'up' | 'down'): void;
  /** ⋯: the place's Rename / Update / Delete menu. */
  onOptions(id: string): void;
  testIDs?: SavedFilterListTestIDs;
};

/**
 * Saved filters at the top of a filter sheet (D12/D13, F-5d, F-5e; ux-spec 12.14), a filled group
 * like the other sections (KD-10.7). One row per filter: bookmark icon and name (tap applies; tap
 * again clears; the one on is in `--primary` with a check), then Move up, Move down and ⋯ (Rename,
 * Update with current filters, Delete) beside it. Renders nothing when there are none. At large
 * text the buttons go under the name, so the name keeps the width.
 */
export function SavedFilterList({
  items,
  activeId,
  onApply,
  onClear,
  onMove,
  onOptions,
  testIDs = SAVED_FILTER_LIST_TEST_IDS,
}: SavedFilterListProps) {
  const stacked = useWindowDimensions().fontScale >= BAR_STACK_AT;
  if (items.length === 0) return null;
  return (
    <ListSection header={SFB.saved.section}>
      {items.map((f, i) => {
        const on = f.id === activeId;
        const buttons = (
          <View className="flex-row items-center">
            <SmallButton
              testID={testIDs.moveUp(f.id)}
              icon={ChevronUp}
              label={fmt(SFB.saved.moveUpLabel, { name: f.name })}
              disabled={i === 0}
              onPress={() => onMove(f.id, 'up')}
            />
            <SmallButton
              testID={testIDs.moveDown(f.id)}
              icon={ChevronDown}
              label={fmt(SFB.saved.moveDownLabel, { name: f.name })}
              disabled={i === items.length - 1}
              onPress={() => onMove(f.id, 'down')}
            />
            <SmallButton
              testID={testIDs.more(f.id)}
              icon={Ellipsis}
              label={fmt(SFB.saved.options, { name: f.name })}
              onPress={() => onOptions(f.id)}
            />
          </View>
        );
        const row = (
          <ListRow
            key={f.id}
            testID={testIDs.item(f.id)}
            icon={Bookmark}
            title={f.name}
            primary={on}
            selected={on}
            selectionRole="button"
            onPress={() => (on ? onClear(f.id) : onApply(f.id))}
            accessibilityLabel={fmt(SFB.saved.item, { name: f.name })}
            accessibilityHint={on ? SFB.saved.hintClear : SFB.saved.hintApply}
            accessory={stacked ? undefined : buttons}
          />
        );
        if (!stacked) return row;
        // Not a `ListRow`, so no hairline between a name and its buttons.
        return (
          <React.Fragment key={f.id}>
            {row}
            <View key={`${f.id}-buttons`} className="flex-row justify-end bg-card pr-0.5">
              {buttons}
            </View>
          </React.Fragment>
        );
      })}
    </ListSection>
  );
}

function SmallButton({
  testID,
  icon,
  label,
  disabled,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn(
        'size-12 items-center justify-center rounded-full active:bg-accent',
        disabled && 'opacity-40',
      )}
    >
      <Icon as={icon} size="md" className="text-muted-foreground" />
    </Pressable>
  );
}
