import type { Translation } from '@/i18n/catalog';

import type { SearchFilterBarStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<SearchFilterBarStrings> = {
  clearSearch: 'Suche löschen',
  filter: 'Filter',
  filterActive: 'Filter, {n} aktiv',
  filterSaved: 'Filter, gespeicherter Filter {name} aktiv',
  sort: 'Sortieren',
  sortActive: 'Sortiert, {sort}',
  saved: {
    section: 'Gespeicherte Filter',
    item: 'Gespeicherter Filter, {name}',
    hintApply: 'Wendet diesen Filter an',
    hintClear: 'Entfernt diesen Filter',
    moveUp: 'Nach oben',
    moveDown: 'Nach unten',
    moveUpLabel: '{name} nach oben',
    moveDownLabel: '{name} nach unten',
    options: 'Optionen für {name}',
  },
};
