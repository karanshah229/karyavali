import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { BS } from '@/features/board/strings';
import { plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { myTasksStrings as M } from '../strings';

import type { MyTasksOptions } from '../domain/sections';

type FilterProps = {
  open: boolean;
  onClose(): void;
  options: MyTasksOptions;
  onChange(patch: Partial<MyTasksOptions>): void;
  onReset(): void;
  /** Open tasks on screen (footer "Show {n} tasks"). */
  count: number;
  /** D12/D13: saved filters of My Tasks at the top. */
  saved: SavedFilterListProps;
  onSaveFilter(): void;
  canSaveFilter: boolean;
};

/** Opens or closes a sheet with `open`. */
function useSheet(open: boolean) {
  const ref = React.useRef<SheetRef>(null);
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);
  return ref;
}

/**
 * My Tasks Filter sheet (F-4b, D12/D13; ux-spec T1): saved filters at the top, then Show (Mine /
 * Created by me) and "Show completed". Changes apply live; footer Reset · Save filter… · Show.
 */
export function MyTasksFilterSheet({
  open,
  onClose,
  options,
  onChange,
  onReset,
  count,
  saved,
  onSaveFilter,
  canSaveFilter,
}: FilterProps) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  const showLabel =
    count === 0
      ? BS.filters.none
      : plural(count, { one: BS.filters.showOne, other: BS.filters.show });
  return (
    <Sheet
      ref={ref}
      onDismiss={onClose}
      maxHeight={0.85}
      accessibilityLabel={BS.filters.filterTitle}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.myTasksList.filterSheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {BS.filters.filterTitle}
        </Text>
        <SavedFilterList {...saved} />
        <Section title={M.options.show}>
          <Radio
            testID={TestIds.myTasksList.show('mine')}
            label={M.options.mine}
            checked={options.show === 'mine'}
            onPress={() => onChange({ show: 'mine' })}
          />
          <Radio
            testID={TestIds.myTasksList.show('created')}
            label={M.options.created}
            checked={options.show === 'created'}
            onPress={() => onChange({ show: 'created' })}
            divider
          />
        </Section>
        <Section title={M.completedTitle}>
          <Pressable
            testID={TestIds.myTasksList.completedToggle}
            onPress={() => onChange({ showCompleted: !options.showCompleted })}
            role="switch"
            accessibilityLabel={M.options.showCompleted}
            accessibilityState={{ checked: options.showCompleted }}
            className="min-h-12 flex-row items-center gap-3 px-3 py-2 active:bg-accent"
          >
            <Text className="flex-1">{M.options.showCompleted}</Text>
            <Switch
              checked={options.showCompleted}
              onCheckedChange={(v) => onChange({ showCompleted: v })}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            />
          </Pressable>
        </Section>
      </ScrollView>
      <View
        className="flex-row flex-wrap items-center gap-3 border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button variant="ghost" testID={TestIds.filters.reset} onPress={onReset}>
          <Text>{BS.filters.reset}</Text>
        </Button>
        <Button
          variant="ghost"
          testID={TestIds.savedFilters.save}
          disabled={!canSaveFilter}
          onPress={onSaveFilter}
        >
          <Text className="text-primary">{BS.savedFilters.saveFilter}</Text>
        </Button>
        <Button className="flex-1" testID={TestIds.filters.show} onPress={onClose}>
          <Text accessibilityLiveRegion="polite">{showLabel}</Text>
        </Button>
      </View>
    </Sheet>
  );
}

type SortProps = {
  open: boolean;
  onClose(): void;
  options: MyTasksOptions;
  onChange(patch: Partial<MyTasksOptions>): void;
};

/** My Tasks Sort sheet (F-4b): Sort by (Due date / Priority), Group (By due date / By project). */
export function MyTasksSortSheet({ open, onClose, options, onChange }: SortProps) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={BS.filters.sortTitle}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.searchFilterBar.sortSheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {BS.filters.sortTitle}
        </Text>
        <Section title={M.options.sort}>
          <Radio
            testID={TestIds.myTasksList.sortBy('due')}
            label={M.options.due}
            checked={options.sort === 'due'}
            onPress={() => onChange({ sort: 'due' })}
          />
          <Radio
            testID={TestIds.myTasksList.sortBy('priority')}
            label={M.options.priority}
            checked={options.sort === 'priority'}
            onPress={() => onChange({ sort: 'priority' })}
            divider
          />
        </Section>
        <Section title={M.options.group}>
          <Radio
            testID={TestIds.myTasksList.groupBy('due')}
            label={M.options.byDue}
            checked={options.group === 'due'}
            onPress={() => onChange({ group: 'due' })}
          />
          <Radio
            testID={TestIds.myTasksList.groupBy('project')}
            label={M.options.byProject}
            checked={options.group === 'project'}
            onPress={() => onChange({ group: 'project' })}
            divider
          />
        </Section>
      </ScrollView>
      <View
        className="flex-row items-center border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button className="flex-1" testID={TestIds.searchFilterBar.sortDone} onPress={onClose}>
          <Text>{BS.filters.done}</Text>
        </Button>
      </View>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="section" role="heading">
        {title}
      </Text>
      <View className="overflow-hidden rounded-lg border border-border">{children}</View>
    </View>
  );
}

function Radio({
  label,
  checked,
  onPress,
  testID,
  divider,
}: {
  label: string;
  checked: boolean;
  onPress(): void;
  testID: string;
  divider?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      className={cn(
        'min-h-12 flex-row items-center px-3 py-2 active:bg-accent',
        divider && 'border-t border-border',
      )}
    >
      <Text className="flex-1">{label}</Text>
      {checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
    </Pressable>
  );
}
