import * as React from 'react';

import { ChoiceGroup, OptionsFooter, OptionsSheet } from '@/components/options-sheet';
import { SavedFilterList, type SavedFilterListProps } from '@/components/search-filter-bar';
import { TestIds } from '@/constants/test-ids';
import { LS } from '@/features/board/m3-strings';
import { BS } from '@/features/board/strings';
import { ProjectPeopleFilter } from '@/features/tasks/components/project-people-filter';
import { plural } from '@/i18n';

import { TABLE_SORTS, type MyTableSort } from '../domain/table';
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
  /** KD-90: the Project and People sections. */
  picks: Pick<
    React.ComponentProps<typeof ProjectPeopleFilter>,
    'choices' | 'projectsById' | 'directory' | 'me'
  >;
};

/**
 * My Tasks Filter sheet (F-4b, D12/D13; ux-spec T1; KD-10.7 `OptionsSheet`): saved filters at the
 * top, then Show (Mine / Created by me / Not created by me / Waiting for my approval), Project and People (KD-90) and Completion. Completion is the same radio group as the
 * project and Search filters (audit P17): "Not done" (default: open tasks, today's completed
 * folded away) or "All" (every completed task too, the former "Show completed" switch). Changes
 * apply live; footer Reset · Save filter · Show.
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
  picks,
}: FilterProps) {
  const showLabel =
    count === 0
      ? BS.filters.none
      : plural(count, { one: BS.filters.showOne, other: BS.filters.show });
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={BS.filters.filterTitle}
      testID={TestIds.myTasksList.filterSheet}
      footer={
        <OptionsFooter
          reset={{ label: BS.filters.reset, onPress: onReset }}
          save={{
            label: BS.savedFilters.saveFilter,
            onPress: onSaveFilter,
            disabled: !canSaveFilter,
          }}
          show={{ label: showLabel, onPress: onClose }}
        />
      }
    >
      <SavedFilterList {...saved} />
      <ChoiceGroup
        title={M.options.show}
        choices={[
          { key: 'mine', label: M.options.mine, testID: TestIds.myTasksList.show('mine') },
          { key: 'created', label: M.options.created, testID: TestIds.myTasksList.show('created') },
          {
            key: 'not_created',
            label: M.options.notCreated,
            testID: TestIds.myTasksList.show('not_created'),
          },
          {
            key: 'to_approve',
            label: M.options.toApprove,
            testID: TestIds.myTasksList.show('to_approve'),
          },
        ]}
        value={options.show}
        onChange={(show) => onChange({ show })}
      />
      <ProjectPeopleFilter
        {...picks}
        open={open}
        picks={options}
        onChange={onChange}
        people="involved"
      />
      <ChoiceGroup
        title={BS.filters.completionTitle}
        choices={[
          // `completed-toggle` stays the testID of the choice that shows completed tasks.
          {
            key: 'all',
            label: BS.filters.completion.all,
            testID: TestIds.myTasksList.completedToggle,
          },
          {
            key: 'not_done',
            label: BS.filters.completion.not_done,
            testID: TestIds.myTasksList.completedOff,
          },
        ]}
        value={options.showCompleted ? 'all' : 'not_done'}
        onChange={(c) => onChange({ showCompleted: c === 'all' })}
      />
    </OptionsSheet>
  );
}

type SortProps = {
  open: boolean;
  onClose(): void;
  options: MyTasksOptions;
  onChange(patch: Partial<MyTasksOptions>): void;
  /** "Group by": only List has groups (KD-68). */
  grouping: boolean;
  /** KD-68: in the Table, its own sort in place of the List's. */
  table?: { sort: MyTableSort; onChange(sort: MyTableSort): void } | null;
};

/** The Table's sorts as the Sort sheet and the Sort button name them. */
export const tableSortName = (sort: MyTableSort['sort']): string =>
  sort === 'project' ? LS.table.project : BS.filters.sort[sort];

/**
 * My Tasks Sort sheet (F-4b; KD-10.7 `OptionsSheet`): "Sort by" (Due date / Priority) and "Group
 * by" (By due date / By project), radio groups as in every Sort sheet. For the Table: what its
 * headers sort by, and "Order", as in a project. "Done" in the header.
 */
export function MyTasksSortSheet({ open, onClose, options, onChange, grouping, table }: SortProps) {
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={BS.filters.sortTitle}
      testID={TestIds.searchFilterBar.sortSheet}
      done={{ label: BS.filters.done, onPress: onClose, testID: TestIds.searchFilterBar.sortDone }}
    >
      {table ? (
        <>
          <ChoiceGroup
            title={BS.filters.sortBy}
            choices={TABLE_SORTS.map((key) => ({
              key,
              label: tableSortName(key),
              testID: TestIds.filters.sort(key),
            }))}
            value={table.sort.sort}
            onChange={(sort) => table.onChange({ ...table.sort, sort })}
          />
          <ChoiceGroup
            testID={TestIds.filters.direction}
            title={BS.filters.direction}
            choices={[
              {
                key: 'asc',
                label: BS.filters.ascending,
                testID: TestIds.filters.directionTo('asc'),
              },
              {
                key: 'desc',
                label: BS.filters.descending,
                testID: TestIds.filters.directionTo('desc'),
              },
            ]}
            value={table.sort.direction}
            onChange={(direction) => table.onChange({ ...table.sort, direction })}
          />
        </>
      ) : (
        <ChoiceGroup
          title={BS.filters.sortBy}
          choices={[
            { key: 'due', label: M.options.due, testID: TestIds.myTasksList.sortBy('due') },
            {
              key: 'priority',
              label: M.options.priority,
              testID: TestIds.myTasksList.sortBy('priority'),
            },
          ]}
          value={options.sort}
          onChange={(sort) => onChange({ sort })}
        />
      )}
      {grouping ? (
        <ChoiceGroup
          title={BS.filters.groupBy}
          choices={[
            { key: 'due', label: M.options.byDue, testID: TestIds.myTasksList.groupBy('due') },
            {
              key: 'project',
              label: M.options.byProject,
              testID: TestIds.myTasksList.groupBy('project'),
            },
          ]}
          value={options.group}
          onChange={(group) => onChange({ group })}
        />
      ) : null}
    </OptionsSheet>
  );
}
