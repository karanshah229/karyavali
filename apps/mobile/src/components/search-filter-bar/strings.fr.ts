import type { Translation } from '@/i18n/catalog';

import type { SearchFilterBarStrings } from './strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<SearchFilterBarStrings> = {
  clearSearch: 'Effacer la recherche',
  filter: 'Filtrer',
  filterActive: 'Filtre, {n} actifs',
  filterSaved: 'Filtre, filtre enregistré {name} actif',
  sort: 'Trier',
  sortActive: 'Tri, {sort}',
  saved: {
    section: 'Filtres enregistrés',
    item: 'Filtre enregistré, {name}',
    hintApply: 'Applique ce filtre',
    hintClear: 'Retire ce filtre',
    moveUp: 'Monter',
    moveDown: 'Descendre',
    moveUpLabel: 'Monter {name}',
    moveDownLabel: 'Descendre {name}',
    options: 'Options de {name}',
  },
};
