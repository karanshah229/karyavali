import { ArrowUpDown, ListFilter, Search, X } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { SFB } from './strings';

/** Font scale from which the icon buttons move under the search box (as ListRow). */
export const BAR_STACK_AT = 1.3;

export type SearchFilterBarTestIDs = {
  input: string;
  clear: string;
  filter: string;
  sort: string;
};

/** testIDs for one place: `{place}.search-input`, `.search-clear`, `.filter-button`, `.sort-button`. */
export function searchFilterBarTestIDs(place: string): SearchFilterBarTestIDs {
  const ids = TestIds.searchFilterBar;
  return {
    input: ids.input(place),
    clear: ids.clear(place),
    filter: ids.filter(place),
    sort: ids.sort(place),
  };
}

export type SearchFilterBarProps = {
  /** Search text (controlled). Filtering is the screen's job; the bar only edits the text. */
  search: string;
  onSearchChange(text: string): void;
  /** Placeholder, e.g. "Search in this project". */
  placeholder: string;
  /** Screen-reader label of the search box, e.g. "Search in project". */
  searchLabel: string;
  /** Opens the screen's filter sheet (saved filters at the top, then the filter sections). */
  onFilterPress(): void;
  /** Number of filters on (badge). 0 or absent = none. */
  filterCount?: number;
  /** Name of the saved filter on screen, if any: the filter icon shows as on even at count 0. */
  activeSavedFilter?: string | null;
  /** Opens the sort options. Absent = no sort button (e.g. Calendar view). */
  onSortPress?: () => void;
  /** Label of a non-default sort ("Due date"): the sort icon shows as on. */
  activeSort?: string | null;
  /** testIDs, usually `searchFilterBarTestIDs(place)`. */
  testIDs: SearchFilterBarTestIDs;
  /** Extra content at the end of the row (e.g. a facepile). Moves with the icons at large text. */
  trailing?: React.ReactNode;
  className?: string;
  /** Ref to the search box, e.g. to focus it on request (Search tab, F-6). */
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
  /** Return key on the search box (e.g. remember the search). */
  onSubmitEditing?: () => void;
  /** Free-text boxes keep autocorrect; ID search turns it off (Search tab). */
  plainText?: boolean;
};

/**
 * The standard search / filter / sort bar (F-5h, D12/D13; ux-spec §9.4): a full-width row of
 * search box · filter icon · sort icon. At large text the icons move to a second line so the
 * search box keeps the full width. Every target is at least 48 dp.
 */
export function SearchFilterBar({
  search,
  onSearchChange,
  placeholder,
  searchLabel,
  onFilterPress,
  filterCount = 0,
  activeSavedFilter = null,
  onSortPress,
  activeSort = null,
  testIDs,
  trailing,
  className,
  inputRef,
  onSubmitEditing,
  plainText = false,
}: SearchFilterBarProps) {
  const { colors } = useColorScheme();
  const stacked = useWindowDimensions().fontScale >= BAR_STACK_AT;
  const filterOn = filterCount > 0 || !!activeSavedFilter;
  const filterLabel = activeSavedFilter
    ? fmt(SFB.filterSaved, { name: activeSavedFilter })
    : filterCount > 0
      ? fmt(SFB.filterActive, { n: filterCount })
      : SFB.filter;

  const box = (
    <View
      className={cn(
        'min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-card pl-3',
        stacked ? 'w-full' : 'min-w-0 flex-1',
      )}
    >
      <Icon as={Search} size={18} className="text-muted-foreground" />
      <TextInput
        ref={inputRef}
        testID={testIDs.input}
        value={search}
        onChangeText={onSearchChange}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={searchLabel}
        returnKeyType="search"
        {...(plainText ? { autoCorrect: false, autoCapitalize: 'none' as const } : {})}
        className="min-h-12 min-w-0 flex-1 text-foreground ios:text-body-ios android:text-body-android"
      />
      {search ? (
        <Pressable
          testID={testIDs.clear}
          onPress={() => onSearchChange('')}
          role="button"
          accessibilityLabel={SFB.clearSearch}
          className="size-12 items-center justify-center"
        >
          <Icon as={X} size={18} className="text-muted-foreground" />
        </Pressable>
      ) : null}
    </View>
  );

  const buttons = (
    <View className="flex-row items-center">
      <BarButton
        testID={testIDs.filter}
        icon={ListFilter}
        label={filterLabel}
        on={filterOn}
        badge={filterCount > 0 ? filterCount : activeSavedFilter ? 'dot' : null}
        onPress={onFilterPress}
      />
      {onSortPress ? (
        <BarButton
          testID={testIDs.sort}
          icon={ArrowUpDown}
          label={activeSort ? fmt(SFB.sortActive, { sort: activeSort }) : SFB.sort}
          on={!!activeSort}
          badge={activeSort ? 'dot' : null}
          onPress={onSortPress}
        />
      ) : null}
      {trailing}
    </View>
  );

  return stacked ? (
    <View className={cn('gap-1', className)}>
      {box}
      <View className="flex-row justify-end">{buttons}</View>
    </View>
  ) : (
    <View className={cn('flex-row items-center gap-1', className)}>
      {box}
      {buttons}
    </View>
  );
}

function BarButton({
  testID,
  icon,
  label,
  on,
  badge,
  onPress,
}: {
  testID: string;
  icon: typeof Search;
  label: string;
  on: boolean;
  /** A count, a dot (on without a count), or nothing. */
  badge: number | 'dot' | null;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      className={cn(
        'size-12 items-center justify-center rounded-full active:bg-accent',
        on && 'bg-primary-tint',
      )}
    >
      <Icon as={icon} size={22} className={on ? 'text-primary' : 'text-foreground'} />
      {badge === 'dot' ? (
        <View className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-primary" />
      ) : badge ? (
        <View className="absolute right-0.5 top-0.5 min-w-5 items-center rounded-full bg-primary px-1">
          <Text
            variant="caption"
            className="font-semibold text-primary-foreground"
            maxFontSizeMultiplier={1.5}
          >
            {badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
