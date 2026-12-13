import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** X1 Search strings (ux-spec §16.2). Feature-local until merged into src/i18n/en.ts. */
const en = {
  placeholder: 'Tasks, projects, IDs',
  clear: 'Clear search',
  scopes: { all: 'All', notDone: 'Not done', done: 'Done', archived: 'Archived' },
  scopeLabel: 'Show',
  recent: 'Recent',
  clearRecent: 'Clear',
  clearRecentLabel: 'Clear recent searches',
  projects: 'Projects',
  tasks: 'Tasks',
  showAll: 'Show all',
  goTo: 'Go to {id}',
  /** M4 (12B.11): a task imported with this original ID. */
  importedFrom: 'Imported from {id}',
  emptyTitle: 'Search your tasks',
  emptyBody: 'Find tasks and projects, including tasks shared with you.',
  noResultsTitle: 'No results for "{q}"',
  noResultsBody: 'Check the spelling or try another word.',
  resultsCount: '{n} results',
  resultsOne: '1 result',
  recentQueryLabel: 'Search again for {q}',
  recentTaskLabel: 'Open {title}',
  projectRowLabel: 'Project {name}',
  /** F-6 bar: filter and sort sheets. */
  filterTitle: 'Filter',
  sortTitle: 'Sort',
  sortBy: 'Sort by',
  sorts: { relevance: 'Best match', updated: 'Recently updated', due: 'Due date' },
  reset: 'Reset',
  done: 'Done',
  /** Spoken name of the filter sheet's Done: the Show list has a "Done" choice too. */
  doneLabel: 'Done, close filter',
} as const;

export type SearchStrings = typeof en;
export const searchStrings = defineStrings('search', en, { hi, fr, de });
