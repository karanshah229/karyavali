import { defineStrings } from '@/i18n/catalog';

import { de } from './filter-strings.de';
import { fr } from './filter-strings.fr';
import { hi } from './filter-strings.hi';

/** Project and People in the My Tasks and Search filters (KD-90). */
const en = {
  project: 'Project',
  /** My Tasks. Search says "Assignee", like the project filter. */
  people: 'People',
  peopleHelp: 'Tasks they created or are also assigned to.',
  any: 'Any',
  selected: '{n} selected',
  searchProjects: 'Search projects',
  searchPeople: 'Search people',
  noneFound: 'No matches',
  archived: 'Archived',
  /** A picked project that was deleted, or that the viewer left. */
  hiddenProject: "A project you can't see",
} as const;

export type FilterStrings = typeof en;
export const FLS = defineStrings('task-filter', en, { hi, fr, de });
