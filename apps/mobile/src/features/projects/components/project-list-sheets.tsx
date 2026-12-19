import * as React from 'react';

import { ChipGroup, ChoiceGroup, OptionsFooter, OptionsSheet } from '@/components/options-sheet';
import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { Chip } from '@/components/ui/chip';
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
 * J1 Projects Filter (F-5k, D12/D13; KD-10.7 `OptionsSheet`): saved filters at the top, then
 * Members (Shared / Only me) and Tasks (overdue, due today, due this week, for me), both multi
 * choices (chips). Changes apply live; footer Reset · Save filter · Show {n} projects.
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
  const set = (patch: Partial<ProjectListOptions>) => onChange({ ...options, ...patch });
  const showLabel =
    count === 0 ? PLS.showNone : plural(count, { one: PLS.showOne, other: PLS.show });
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={PLS.filterTitle}
      testID={TestIds.filters.sheet}
      footer={
        <OptionsFooter
          reset={{
            label: PLS.reset,
            onPress: () => onChange({ ...DEFAULT_PROJECT_LIST, sort: options.sort }),
          }}
          save={{ label: PLS.saveFilter, onPress: onSaveFilter, disabled: !canSaveFilter }}
          show={{ label: showLabel, onPress: onClose }}
        />
      }
    >
      <SavedFilterList {...saved} />
      <ChipGroup title={PLS.members}>
        {PROJECT_KINDS.map((k) => (
          <Chip
            key={k}
            testID={TestIds.projectsListBar.kind(k)}
            label={PLS.kinds[k]}
            selected={options.kinds.includes(k)}
            onPress={() => set({ kinds: toggle(options.kinds, k) })}
          />
        ))}
      </ChipGroup>
      <ChipGroup title={PLS.tasks}>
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
      </ChipGroup>
    </OptionsSheet>
  );
}

type SortProps = {
  open: boolean;
  onClose(): void;
  options: ProjectListOptions;
  onChange(options: ProjectListOptions): void;
};

/**
 * J1 Projects Sort (F-5k; KD-10.7 `OptionsSheet`): "Sort by" Default (Personal first, then recent
 * activity) · Name · Recently updated, a radio group. "Done" in the header.
 */
export function ProjectListSortSheet({ open, onClose, options, onChange }: SortProps) {
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={PLS.sortTitle}
      testID={TestIds.searchFilterBar.sortSheet}
      done={{ label: PLS.done, onPress: onClose, testID: TestIds.searchFilterBar.sortDone }}
    >
      <ChoiceGroup
        title={PLS.sortBy}
        choices={PROJECT_LIST_SORTS.map((key) => ({
          key,
          label: PLS.sorts[key],
          testID: TestIds.projectsListBar.sort(key),
        }))}
        value={options.sort}
        onChange={(sort) => onChange({ ...options, sort })}
      />
    </OptionsSheet>
  );
}
