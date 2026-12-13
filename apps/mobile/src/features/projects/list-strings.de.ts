import type { Translation } from '@/i18n/catalog';

import type { ProjectListStrings } from './list-strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<ProjectListStrings> = {
  searchPlaceholder: 'Projekte suchen',
  searchLabel: 'Projekte suchen',
  filterTitle: 'Filter',
  sortTitle: 'Sortieren',
  members: 'Mitglieder',
  kinds: { shared: 'Geteilt', solo: 'Nur ich' },
  tasks: 'Aufgaben',
  due: {
    overdue: 'Mit überfälligen Aufgaben',
    today: 'Mit Aufgaben für heute',
    this_week: 'Mit Aufgaben diese Woche',
  },
  mine: 'Mit Aufgaben für mich',
  sortBy: 'Sortieren nach',
  sorts: { default: 'Standard', name: 'Name', updated: 'Zuletzt aktualisiert' },
  reset: 'Zurücksetzen',
  saveFilter: 'Filter speichern…',
  showNone: 'Keine Projekte',
  showOne: '{n} Projekt anzeigen',
  show: '{n} Projekte anzeigen',
  done: 'Fertig',
  noMatchTitle: 'Keine passenden Projekte',
  noMatchBody: 'Versuche ein anderes Wort oder lösche die Filter.',
  clearFilters: 'Filter löschen',
  sortedBy: 'Sortiert nach',
  defaultName: 'Meine Ansicht',
};
