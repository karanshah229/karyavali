import type { Translation } from '@/i18n/catalog';

import type { SearchStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<SearchStrings> = {
  placeholder: 'Aufgaben, Projekte, IDs',
  clear: 'Suche löschen',
  scopes: { all: 'Alle', notDone: 'Offen', done: 'Erledigt', archived: 'Archiviert' },
  scopeLabel: 'Zeigen',
  recent: 'Zuletzt',
  clearRecent: 'Löschen',
  clearRecentLabel: 'Letzte Suchen löschen',
  projects: 'Projekte',
  tasks: 'Aufgaben',
  showAll: 'Alle zeigen',
  goTo: 'Zu {id}',
  importedFrom: 'Importiert aus {id}',
  emptyTitle: 'Deine Aufgaben durchsuchen',
  emptyBody: 'Finde Aufgaben und Projekte, auch mit dir geteilte Aufgaben.',
  noResultsTitle: 'Keine Treffer für „{q}“',
  noResultsBody: 'Prüf die Schreibweise oder versuch ein anderes Wort.',
  resultsCount: '{n} Treffer',
  resultsOne: '{n} Treffer',
  recentQueryLabel: 'Erneut nach {q} suchen',
  recentTaskLabel: '{title} öffnen',
  projectRowLabel: 'Projekt {name}',
  filterTitle: 'Filter',
  sortTitle: 'Sortieren',
  sortBy: 'Sortieren nach',
  sorts: { relevance: 'Beste Treffer', updated: 'Zuletzt geändert', due: 'Fälligkeit' },
  reset: 'Zurücksetzen',
  done: 'Fertig',
  doneLabel: 'Fertig, Filter schließen',
};
