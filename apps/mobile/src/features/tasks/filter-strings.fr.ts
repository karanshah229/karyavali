import type { Translation } from '@/i18n/catalog';

import type { FilterStrings } from './filter-strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<FilterStrings> = {
  project: 'Projet',
  people: 'Personnes',
  peopleHelp: "Tâches qu'elles ont créées ou qui leur sont aussi attribuées.",
  any: 'Tous',
  selected: 'Sélection : {n}',
  searchProjects: 'Rechercher des projets',
  searchPeople: 'Rechercher des personnes',
  noneFound: 'Aucun résultat',
  archived: 'Archivé',
  hiddenProject: 'Un projet que vous ne voyez pas',
};
