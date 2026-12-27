import * as React from 'react';
import { View } from 'react-native';

import {
  GROUPABLE_FIELD_TYPES,
  PRIORITIES,
  SORTABLE_FIELD_TYPES,
  type FieldDef,
  type Tag,
} from '@karyavali/shared';

import {
  ChipGroup,
  ChoiceGroup,
  OptionsFooter,
  OptionsSheet,
  type Choice,
} from '@/components/options-sheet';
import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { Chip } from '@/components/ui/chip';
import { TestIds } from '@/constants/test-ids';
import { DUE_FILTERS, GROUP_KEYS, SORT_KEYS, type BoardFilters, type PriorityFilter } from '@/data';
import { FieldFilterControl } from '@/features/fields/components/field-filter-control';
import { liveFields } from '@/features/fields/domain/field-format';
import { FS } from '@/features/fields/strings';
import { APS } from '@/features/tasks/approval-strings';
import { fmt, plural } from '@/i18n';

import {
  COMPLETION_CHOICES,
  completionCategories,
  completionChoice,
  type CompletionChoice,
} from '../domain/done-filter';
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
  /** KD-91: a task here has an approver. */
  approval?: boolean;
  /** F-5h: the signed-in person; Assignee then starts with "Me" (the former "Mine" chip). */
  me?: string | null;
  /** D12/D13: the place's saved filters, listed at the top. */
  saved?: SavedFilterListProps;
  /** M2b "Save filter" (12.14): shown when given; enabled when the view differs from default. */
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
 * J4 Filter (F-5h, D12/D13; KD-10.7 `OptionsSheet`): saved filters at the top (tap applies, tap
 * again clears, Move up / Move down, ⋯), then Completion (radio, as My Tasks and Search), Approval
 * (KD-91, where a task has an approver), Priority, Due, Assignee, Tags and Fields. Changes apply live; the footer shows the live count
 * and closes. Sort and grouping are in `SortSheet`.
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
  approval = false,
  me = null,
  saved,
  onSaveFilter,
  canSaveFilter = false,
  fieldDefs,
}: FilterSheetProps) {
  const fields = liveFields(fieldDefs);
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });
  const showLabel =
    count === 0
      ? BS.filters.none
      : plural(count, { one: BS.filters.showOne, other: BS.filters.show });
  const others = me ? people.filter((p) => p.personId !== me) : people;
  const completion: Choice<CompletionChoice>[] = COMPLETION_CHOICES.map((c) => ({
    key: c,
    label: BS.filters.completion[c],
    testID: TestIds.filters.category(c),
  }));
  const due: Choice<BoardFilters['due']>[] = DUE_FILTERS.map((key) => ({
    key,
    label: BS.filters.dueOptions[key],
    testID: TestIds.filters.due(key),
  }));

  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={BS.filters.filterTitle}
      testID={TestIds.filters.sheet}
      footer={
        <OptionsFooter
          reset={{ label: BS.filters.reset, onPress: onReset }}
          save={
            onSaveFilter
              ? {
                  label: BS.savedFilters.saveFilter,
                  onPress: onSaveFilter,
                  disabled: !canSaveFilter,
                }
              : undefined
          }
          show={{ label: showLabel, onPress: onClose }}
        />
      }
    >
      {saved ? <SavedFilterList {...saved} /> : null}

      <ChoiceGroup
        title={BS.filters.completionTitle}
        choices={completion}
        value={completionChoice(filters.categories)}
        onChange={(c) => set({ categories: completionCategories(c) })}
      />

      {approval || filters.waitingForApproval ? (
        <ChoiceGroup
          title={BS.filters.approvalTitle}
          choices={[
            {
              key: 'all',
              label: BS.filters.completion.all,
              testID: TestIds.filters.approval('all'),
            },
            {
              key: 'waiting',
              label: APS.waiting,
              testID: TestIds.filters.approval('waiting'),
            },
          ]}
          value={filters.waitingForApproval ? 'waiting' : 'all'}
          onChange={(key) => set({ waitingForApproval: key === 'waiting' || undefined })}
        />
      ) : null}

      <ChipGroup title={BS.filters.priority}>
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
      </ChipGroup>

      <ChoiceGroup
        title={BS.filters.due}
        choices={due}
        value={filters.due}
        onChange={(key) => set({ due: key })}
      />

      {people.length > 1 ? (
        <ChipGroup title={BS.filters.assignee}>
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
              onPress={() => set({ assigneeIds: toggle(filters.assigneeIds ?? [], p.personId) })}
            />
          ))}
        </ChipGroup>
      ) : null}

      {Object.keys(tags).length > 0 ? (
        <ChipGroup title={BS.filters.tags}>
          {Object.entries(tags).map(([id, tag]) => (
            <Chip
              key={id}
              testID={TestIds.filters.tag(id)}
              label={tag.name}
              selected={filters.tagIds.includes(id)}
              onPress={() => set({ tagIds: toggle(filters.tagIds, id) })}
            />
          ))}
        </ChipGroup>
      ) : null}
      {fields.length > 0 ? (
        // Each field is a section of its own, the field name as its header (12B.6).
        <View testID={TestIds.fieldFilters.section} className="gap-groups">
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
    </OptionsSheet>
  );
}

/**
 * Sort (F-5h; KD-10.7 `OptionsSheet`): the sort icon's sheet. "Sort by", then "Order" (Ascending /
 * Descending, not for Manual), then "Group by" (List view) or "Lanes" (Swimlane view), each a radio group. Changes apply
 * live; "Done" in the header closes.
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
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });

  const sorts: Choice<string>[] = [
    ...SORT_KEYS.map((key) => ({
      key: key as string,
      label: BS.filters.sort[key as keyof typeof BS.filters.sort],
      testID: TestIds.filters.sort(key),
    })),
    ...sortFields.map(({ id, def }) => ({
      key: `field:${id}`,
      label: def.name,
      testID: TestIds.fieldFilters.sort(id),
    })),
  ];
  const directions: Choice<'asc' | 'desc'>[] = [
    { key: 'asc', label: BS.filters.ascending, testID: TestIds.filters.directionTo('asc') },
    { key: 'desc', label: BS.filters.descending, testID: TestIds.filters.directionTo('desc') },
  ];
  const laneChoices: Choice<string>[] = [
    ...(['assignee', 'priority', 'tag'] as const).map((key) => ({
      key: key as string,
      label: LS.lanes[key],
      testID: TestIds.swimlanes.lanesBy(key),
    })),
    ...groupFields.map(({ id, def }) => ({
      key: `field:${id}`,
      label: def.name,
      testID: TestIds.fieldFilters.lanes(id),
    })),
  ];
  const groups: Choice<string>[] = [
    ...GROUP_KEYS.map((key) => ({
      key: key as string,
      label: BS.filters.group[key as keyof typeof BS.filters.group],
      // Spoken apart from the Sort by rows with the same words ("Priority", "Due date").
      accessibilityLabel: BS.filters.groupLabel[key as keyof typeof BS.filters.groupLabel],
      testID: TestIds.filters.group(key),
    })),
    ...groupFields.map(({ id, def }) => ({
      key: `field:${id}`,
      label: def.name,
      accessibilityLabel: fmt(FS.filters.groupBy, { field: def.name }),
      testID: TestIds.fieldFilters.group(id),
    })),
  ];

  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={BS.filters.sortTitle}
      testID={TestIds.searchFilterBar.sortSheet}
      done={{
        label: BS.filters.done,
        onPress: onClose,
        testID: TestIds.searchFilterBar.sortDone,
      }}
    >
      {showSort ? (
        <ChoiceGroup
          title={BS.filters.sortBy}
          choices={sorts}
          value={filters.sort}
          onChange={(key) => set({ sort: key as BoardFilters['sort'] })}
        />
      ) : null}
      {showSort && filters.sort !== 'manual' ? (
        <ChoiceGroup
          testID={TestIds.filters.direction}
          title={BS.filters.direction}
          choices={directions}
          value={filters.direction}
          onChange={(direction) => set({ direction })}
        />
      ) : null}

      {lanes ? (
        <ChoiceGroup
          title={LS.lanes.title}
          choices={laneChoices}
          value={lanes.value}
          onChange={(key) => lanes.onChange(key as LanesBy)}
        />
      ) : null}

      {showGroup ? (
        <ChoiceGroup
          title={BS.filters.groupBy}
          choices={groups}
          value={filters.group}
          onChange={(key) => set({ group: key as BoardFilters['group'] })}
        />
      ) : null}
    </OptionsSheet>
  );
}
