import * as React from 'react';

import { ChoiceGroup, OptionsFooter, OptionsSheet } from '@/components/options-sheet';
import { TestIds } from '@/constants/test-ids';
import { ProjectPeopleFilter } from '@/features/tasks/components/project-people-filter';
import type { Picks } from '@/features/tasks/domain/project-people';

import { SEARCH_SORTS, type SearchScope, type SearchSort } from '../domain/search-index';
import { searchStrings as X } from '../strings';

export const SEARCH_SCOPES: SearchScope[] = ['all', 'notDone', 'done', 'archived'];
export const DEFAULT_SEARCH_SCOPE: SearchScope = 'notDone';

/**
 * X1 Search Filter (F-6; KD-10.7 `OptionsSheet`): the "Show" choice All · Not done (default) ·
 * Done · Archived, the same radio group as Completion in the project and My Tasks filters (audit
 * P17), with Archived added; then Project and Assignee (KD-90). Applies live; footer Reset · Done (Search has no count before a
 * query and no saved filters).
 */
export function SearchFilterSheet({
  open,
  onClose,
  scope,
  onScopeChange,
  picks,
  onPicksChange,
  onReset,
  sections,
}: {
  open: boolean;
  onClose(): void;
  scope: SearchScope;
  onScopeChange(scope: SearchScope): void;
  picks: Picks;
  onPicksChange(patch: Partial<Picks>): void;
  onReset(): void;
  sections: Pick<
    React.ComponentProps<typeof ProjectPeopleFilter>,
    'choices' | 'projectsById' | 'directory' | 'me'
  >;
}) {
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={X.filterTitle}
      testID={TestIds.filters.sheet}
      footer={
        <OptionsFooter
          reset={{ label: X.reset, onPress: onReset }}
          // Spoken apart from the "Done" choice of Show.
          show={{ label: X.done, onPress: onClose, accessibilityLabel: X.doneLabel }}
        />
      }
    >
      <ChoiceGroup
        title={X.scopeLabel}
        choices={SEARCH_SCOPES.map((s) => ({
          key: s,
          label: X.scopes[s],
          testID: TestIds.searchTab.scope(s),
        }))}
        value={scope}
        onChange={onScopeChange}
      />
      <ProjectPeopleFilter
        {...sections}
        open={open}
        picks={picks}
        onChange={onPicksChange}
        people="assigned"
      />
    </OptionsSheet>
  );
}

/**
 * X1 Search Sort (F-6; KD-10.7 `OptionsSheet`): "Sort by" Best match (default) · Recently updated
 * · Due date. Tasks only. "Done" in the header.
 */
export function SearchSortSheet({
  open,
  onClose,
  sort,
  onSortChange,
}: {
  open: boolean;
  onClose(): void;
  sort: SearchSort;
  onSortChange(sort: SearchSort): void;
}) {
  return (
    <OptionsSheet
      open={open}
      onClose={onClose}
      title={X.sortTitle}
      testID={TestIds.searchFilterBar.sortSheet}
      done={{ label: X.done, onPress: onClose, testID: TestIds.searchFilterBar.sortDone }}
    >
      <ChoiceGroup
        title={X.sortBy}
        choices={SEARCH_SORTS.map((key) => ({
          key,
          label: X.sorts[key],
          testID: TestIds.searchTabBar.sort(key),
        }))}
        value={sort}
        onChange={onSortChange}
      />
    </OptionsSheet>
  );
}
