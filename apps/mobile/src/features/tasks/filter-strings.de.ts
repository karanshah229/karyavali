import type { Translation } from '@/i18n/catalog';

import type { FilterStrings } from './filter-strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<FilterStrings> = {
  project: 'Projekt',
  people: 'Personen',
  peopleHelp: 'Aufgaben, die sie erstellt haben oder die auch ihnen zugewiesen sind.',
  any: 'Alle',
  selected: '{n} ausgewählt',
  searchProjects: 'Projekte suchen',
  searchPeople: 'Personen suchen',
  noneFound: 'Keine Treffer',
  archived: 'Archiviert',
  hiddenProject: 'Ein Projekt, das du nicht sehen kannst',
};
