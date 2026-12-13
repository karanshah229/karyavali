import { defineStrings } from '@/i18n/catalog';

import { de } from './list-strings.de';
import { fr } from './list-strings.fr';
import { hi } from './list-strings.hi';

/**
 * J1 Projects list search / filter / sort bar (F-5k; ux-spec J1, 9.9). Feature-local until merged
 * into src/i18n/en.ts. Use `fmt()` from '@/i18n'.
 */
const en = {
  searchPlaceholder: 'Search projects',
  searchLabel: 'Search projects',
  filterTitle: 'Filter',
  sortTitle: 'Sort',
  members: 'Members',
  kinds: { shared: 'Shared', solo: 'Only me' },
  tasks: 'Tasks',
  due: {
    overdue: 'Has overdue tasks',
    today: 'Has tasks due today',
    this_week: 'Has tasks due this week',
  },
  mine: 'Has tasks for me',
  sortBy: 'Sort by',
  sorts: { default: 'Default', name: 'Name', updated: 'Recently updated' },
  reset: 'Reset',
  saveFilter: 'Save filter…',
  showNone: 'No projects',
  showOne: 'Show 1 project',
  show: 'Show {n} projects',
  done: 'Done',
  noMatchTitle: 'No matching projects',
  noMatchBody: 'Try another word or clear the filters.',
  clearFilters: 'Clear filters',
  sortedBy: 'Sorted by',
  defaultName: 'My view',
} as const;

export type ProjectListStrings = typeof en;
export const PLS = defineStrings('project-list', en, { hi, fr, de });
