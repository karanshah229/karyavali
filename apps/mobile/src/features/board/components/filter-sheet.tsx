import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  GROUPABLE_FIELD_TYPES,
  PRIORITIES,
  SORTABLE_FIELD_TYPES,
  type FieldDef,
  type Tag,
} from '@karyavali/shared';

import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { DUE_FILTERS, GROUP_KEYS, SORT_KEYS, type BoardFilters, type PriorityFilter } from '@/data';
import { FieldFilterControl } from '@/features/fields/components/field-filter-control';
import { liveFields } from '@/features/fields/domain/field-format';
import { FS } from '@/features/fields/strings';
import { fmt, plural } from '@/i18n';

import { DONE_CHOICES, doneChoiceSelected, toggleDoneChoice } from '../domain/done-filter';
import { LS } from '../m3-strings';
import { BS } from '../strings';
import { PRIORITY_ICON } from './meta-icons';

import type { LanesBy } from '../stores/board-prefs';

type FilterSheetProps = {
  open: boolean;
  onClose(): void;
  filters: BoardFilters;
  onChange(filters: BoardFilters): void;
  onReset(): void;
  /** Live count of tasks matching (footer button). */
  count: number;
  tags: Record<string, Tag>;
  /** M2 People filter: people to offer (members and assignees), with names. */
  people?: readonly { personId: string; name: string }[];
  /** F-5h: the signed-in person; Assignee then starts with "Me" (the former "Mine" chip). */
  me?: string | null;
  /** D12/D13: the place's saved filters, listed at the top. */
  saved?: SavedFilterListProps;
  /** M2b "Save filter…" (12.14): shown when given; enabled when the view differs from default. */
  onSaveFilter?: () => void;
  canSaveFilter?: boolean;
  /** M4 (12B.6): the project's fields (FIELDS section). */
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
};

type SortSheetProps = {
  open: boolean;
  onClose(): void;
  filters: BoardFilters;
  onChange(filters: BoardFilters): void;
  /** M3: Calendar has no "Sort by" (12A.9). Default shown. */
  showSort?: boolean;
  /** "Group by" (List view). */
  showGroup: boolean;
  /** M3 Swimlanes: "Lanes" replaces "Group by" (12A.12). */
  lanes?: { value: LanesBy; onChange(value: LanesBy): void };
  /** M4 (12B.6): field sorts, Select grouping and lanes. */
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
};

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * J4 Filter (F-5h, D12/D13): saved filters at the top (tap applies, tap again clears, Move up /
 * Move down, ⋯), then Completion, Priority, Due, Assignee, Tags and Fields. Changes apply live;
 * the footer shows the live count and closes. Sort and grouping are in `SortSheet`.
 */
export function FilterSheet({
  open,
  onClose,
  filters,
  onChange,
  onReset,
  count,
  tags,
  people = [],
  me = null,
  saved,
  onSaveFilter,
  canSaveFilter = false,
  fieldDefs,
}: FilterSheetProps) {
  const fields = liveFields(fieldDefs);
  const ref = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);

  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });
  const showLabel =
    count === 0
      ? BS.filters.none
      : plural(count, { one: BS.filters.showOne, other: BS.filters.show });
  const others = me ? people.filter((p) => p.personId !== me) : people;

  return (
    <Sheet
      ref={ref}
      onDismiss={onClose}
      maxHeight={0.85}
      accessibilityLabel={BS.filters.filterTitle}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.filters.sheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {BS.filters.filterTitle}
        </Text>

        {saved ? <SavedFilterList {...saved} /> : null}

        <Section title={BS.filters.completionTitle}>
          <View className="flex-row flex-wrap gap-2">
            {DONE_CHOICES.map((c) => (
              <Chip
                key={c}
                testID={TestIds.filters.category(c)}
                label={BS.filters.completion[c]}
                selected={doneChoiceSelected(filters.categories, c)}
                onPress={() => {
                  // Never filter out everything: that would hide every task with no way back.
                  const next = toggleDoneChoice(filters.categories, c);
                  if (next) set({ categories: next });
                }}
              />
            ))}
          </View>
        </Section>

        <Section title={BS.filters.priority}>
          <View className="flex-row flex-wrap gap-2">
            {([...[...PRIORITIES].reverse(), 'none'] as PriorityFilter[]).map((p) => (
              <Chip
                key={p}
                testID={TestIds.filters.priority(p)}
                icon={p === 'none' ? undefined : PRIORITY_ICON[p]}
                label={BS.priority[p]}
                selected={filters.priorities.includes(p)}
                onPress={() => set({ priorities: toggle(filters.priorities, p) })}
              />
            ))}
          </View>
        </Section>

        <Section title={BS.filters.due}>
          <View className="overflow-hidden rounded-lg border border-border">
            {DUE_FILTERS.map((key) => (
              <RadioRow
                key={key}
                testID={TestIds.filters.due(key)}
                label={BS.filters.dueOptions[key]}
                checked={filters.due === key}
                onPress={() => set({ due: key })}
              />
            ))}
          </View>
        </Section>

        {people.length > 1 ? (
          <Section title={BS.filters.assignee}>
            <View className="flex-row flex-wrap gap-2">
              {me ? (
                <Chip
                  testID={TestIds.filters.assignee(me)}
                  label={BS.filters.me}
                  selected={(filters.assigneeIds ?? []).includes(me)}
                  onPress={() => set({ assigneeIds: toggle(filters.assigneeIds ?? [], me) })}
                />
              ) : null}
              {others.map((p) => (
                <Chip
                  key={p.personId}
                  testID={TestIds.filters.assignee(p.personId)}
                  label={p.name}
                  selected={(filters.assigneeIds ?? []).includes(p.personId)}
                  onPress={() =>
                    set({ assigneeIds: toggle(filters.assigneeIds ?? [], p.personId) })
                  }
                />
              ))}
            </View>
          </Section>
        ) : null}

        {Object.keys(tags).length > 0 ? (
          <Section title={BS.filters.tags}>
            <View className="flex-row flex-wrap gap-2">
              {Object.entries(tags).map(([id, tag]) => (
                <Chip
                  key={id}
                  testID={TestIds.filters.tag(id)}
                  label={tag.name}
                  selected={filters.tagIds.includes(id)}
                  onPress={() => set({ tagIds: toggle(filters.tagIds, id) })}
                />
              ))}
            </View>
          </Section>
        ) : null}
        {fields.length > 0 ? (
          <View testID={TestIds.fieldFilters.section} className="gap-4">
            <Text variant="section" role="heading">
              {FS.filters.section}
            </Text>
            {fields.map(({ id, def }) => (
              <FieldFilterControl
                key={id}
                fieldId={id}
                def={def}
                value={filters.fields?.[id] ?? null}
                onChange={(c) => {
                  const next = { ...(filters.fields ?? {}) };
                  if (c) next[id] = c;
                  else delete next[id];
                  set({ fields: Object.keys(next).length ? next : undefined });
                }}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View
        className="flex-row items-center gap-3 border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button variant="ghost" testID={TestIds.filters.reset} onPress={onReset}>
          <Text>{BS.filters.reset}</Text>
        </Button>
        {onSaveFilter ? (
          <Button
            variant="ghost"
            testID={TestIds.savedFilters.save}
            disabled={!canSaveFilter}
            onPress={onSaveFilter}
          >
            <Text className="text-primary">{BS.savedFilters.saveFilter}</Text>
          </Button>
        ) : null}
        <Button className="flex-1" testID={TestIds.filters.show} onPress={onClose}>
          <Text accessibilityLiveRegion="polite">{showLabel}</Text>
        </Button>
      </View>
    </Sheet>
  );
}

/**
 * Sort (F-5h): the sort icon's sheet. "Sort by" + direction, then "Group by" (List view) or
 * "Lanes" (Swimlane view). Changes apply live; "Done" closes.
 */
export function SortSheet({
  open,
  onClose,
  filters,
  onChange,
  showSort = true,
  showGroup,
  lanes,
  fieldDefs,
}: SortSheetProps) {
  const fields = liveFields(fieldDefs);
  const sortFields = fields.filter((f) => SORTABLE_FIELD_TYPES.includes(f.def.type));
  const groupFields = fields.filter((f) => GROUPABLE_FIELD_TYPES.includes(f.def.type));
  const ref = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });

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

        {showSort ? (
          <Section title={BS.filters.sortBy}>
            <View className="overflow-hidden rounded-lg border border-border">
              {SORT_KEYS.map((key) => (
                <RadioRow
                  key={key}
                  testID={TestIds.filters.sort(key)}
                  label={BS.filters.sort[key as keyof typeof BS.filters.sort]}
                  checked={filters.sort === key}
                  onPress={() => set({ sort: key })}
                />
              ))}
              {sortFields.map(({ id, def }) => (
                <RadioRow
                  key={id}
                  testID={TestIds.fieldFilters.sort(id)}
                  label={def.name}
                  checked={filters.sort === `field:${id}`}
                  onPress={() => set({ sort: `field:${id}` })}
                />
              ))}
            </View>
            {filters.sort !== 'manual' ? (
              <Chip
                testID={TestIds.filters.direction}
                icon={filters.direction === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow}
                label={filters.direction === 'asc' ? BS.filters.ascending : BS.filters.descending}
                onPress={() => set({ direction: filters.direction === 'asc' ? 'desc' : 'asc' })}
                className="self-start"
              />
            ) : null}
          </Section>
        ) : null}

        {lanes ? (
          <Section title={LS.lanes.title}>
            <View className="flex-row flex-wrap gap-2">
              {(['assignee', 'priority', 'tag'] as const).map((key) => (
                <Chip
                  key={key}
                  testID={TestIds.swimlanes.lanesBy(key)}
                  label={LS.lanes[key]}
                  selected={lanes.value === key}
                  onPress={() => lanes.onChange(key)}
                />
              ))}
              {groupFields.map(({ id, def }) => (
                <Chip
                  key={id}
                  testID={TestIds.fieldFilters.lanes(id)}
                  label={def.name}
                  selected={lanes.value === `field:${id}`}
                  onPress={() => lanes.onChange(`field:${id}`)}
                />
              ))}
            </View>
          </Section>
        ) : null}

        {showGroup ? (
          <Section title={BS.filters.groupBy}>
            <View className="flex-row flex-wrap gap-2">
              {GROUP_KEYS.map((key) => (
                <Chip
                  key={key}
                  testID={TestIds.filters.group(key)}
                  label={BS.filters.group[key as keyof typeof BS.filters.group]}
                  accessibilityLabel={
                    BS.filters.groupLabel[key as keyof typeof BS.filters.groupLabel]
                  }
                  selected={filters.group === key}
                  onPress={() => set({ group: key })}
                />
              ))}
              {groupFields.map(({ id, def }) => (
                <Chip
                  key={id}
                  testID={TestIds.fieldFilters.group(id)}
                  label={def.name}
                  accessibilityLabel={fmt(FS.filters.groupBy, { field: def.name })}
                  selected={filters.group === `field:${id}`}
                  onPress={() => set({ group: `field:${id}` })}
                />
              ))}
            </View>
          </Section>
        ) : null}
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
      {children}
    </View>
  );
}

function RadioRow({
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
