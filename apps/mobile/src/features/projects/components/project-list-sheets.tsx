import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { plural } from '@/i18n';

import {
  DEFAULT_PROJECT_LIST,
  PROJECT_DUE,
  PROJECT_KINDS,
  PROJECT_LIST_SORTS,
  type ProjectListOptions,
} from '../domain/project-list-filter';
import { PLS } from '../list-strings';

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function useSheet(open: boolean) {
  const ref = React.useRef<SheetRef>(null);
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);
  return ref;
}

type FilterProps = {
  open: boolean;
  onClose(): void;
  options: ProjectListOptions;
  onChange(options: ProjectListOptions): void;
  /** Projects shown with these filters (footer button). */
  count: number;
  /** D12/D13: saved views of the Projects list (scope `projects`), listed first. */
  saved: SavedFilterListProps;
  onSaveFilter(): void;
  canSaveFilter: boolean;
};

/**
 * J1 Projects Filter (F-5k, D12/D13): saved filters at the top, then Members (Shared / Only me)
 * and Tasks (overdue, due today, due this week, for me). Changes apply live; footer Reset ·
 * Save filter… · Show {n} projects.
 */
export function ProjectListFilterSheet({
  open,
  onClose,
  options,
  onChange,
  count,
  saved,
  onSaveFilter,
  canSaveFilter,
}: FilterProps) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  const set = (patch: Partial<ProjectListOptions>) => onChange({ ...options, ...patch });
  const showLabel =
    count === 0 ? PLS.showNone : plural(count, { one: PLS.showOne, other: PLS.show });
  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={PLS.filterTitle}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.filters.sheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {PLS.filterTitle}
        </Text>
        <SavedFilterList {...saved} />
        <Section title={PLS.members}>
          <View className="flex-row flex-wrap gap-2">
            {PROJECT_KINDS.map((k) => (
              <Chip
                key={k}
                testID={TestIds.projectsListBar.kind(k)}
                label={PLS.kinds[k]}
                selected={options.kinds.includes(k)}
                onPress={() => set({ kinds: toggle(options.kinds, k) })}
              />
            ))}
          </View>
        </Section>
        <Section title={PLS.tasks}>
          <View className="flex-row flex-wrap gap-2">
            {PROJECT_DUE.map((d) => (
              <Chip
                key={d}
                testID={TestIds.projectsListBar.due(d)}
                label={PLS.due[d]}
                selected={options.due.includes(d)}
                onPress={() => set({ due: toggle(options.due, d) })}
              />
            ))}
            <Chip
              testID={TestIds.projectsListBar.mine}
              label={PLS.mine}
              selected={options.mine}
              onPress={() => set({ mine: !options.mine })}
            />
          </View>
        </Section>
      </ScrollView>
      <View
        className="flex-row items-center gap-3 border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button
          variant="ghost"
          testID={TestIds.filters.reset}
          onPress={() => onChange({ ...DEFAULT_PROJECT_LIST, sort: options.sort })}
        >
          <Text>{PLS.reset}</Text>
        </Button>
        <Button
          variant="ghost"
          testID={TestIds.savedFilters.save}
          disabled={!canSaveFilter}
          onPress={onSaveFilter}
        >
          <Text className="text-primary">{PLS.saveFilter}</Text>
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
  options: ProjectListOptions;
  onChange(options: ProjectListOptions): void;
};

/** J1 Projects Sort (F-5k): Default (Personal first, then recent activity) · Name · Recently updated. */
export function ProjectListSortSheet({ open, onClose, options, onChange }: SortProps) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={PLS.sortTitle}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.searchFilterBar.sortSheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {PLS.sortTitle}
        </Text>
        <Section title={PLS.sortBy}>
          <View className="overflow-hidden rounded-lg border border-border">
            {PROJECT_LIST_SORTS.map((key) => (
              <RadioRow
                key={key}
                testID={TestIds.projectsListBar.sort(key)}
                label={PLS.sorts[key]}
                checked={options.sort === key}
                onPress={() => onChange({ ...options, sort: key })}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View
        className="flex-row items-center border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button className="flex-1" testID={TestIds.searchFilterBar.sortDone} onPress={onClose}>
          <Text>{PLS.done}</Text>
        </Button>
      </View>
    </Sheet>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="section" role="heading">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function RadioRow({
  label,
  checked,
  onPress,
  testID,
}: {
  label: string;
  checked: boolean;
  onPress(): void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      className="min-h-12 flex-row items-center px-3 active:bg-accent"
    >
      <Text className="flex-1">{label}</Text>
      {checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
    </Pressable>
  );
}
