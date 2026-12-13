import type { Translation } from '@/i18n/catalog';

import type { SearchStrings } from './strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<SearchStrings> = {
  placeholder: 'Tâches, projets, ID',
  clear: 'Effacer la recherche',
  scopes: { all: 'Tout', notDone: 'À faire', done: 'Terminées', archived: 'Archivées' },
  scopeLabel: 'Afficher',
  recent: 'Récentes',
  clearRecent: 'Effacer',
  clearRecentLabel: 'Effacer les recherches récentes',
  projects: 'Projets',
  tasks: 'Tâches',
  showAll: 'Tout afficher',
  goTo: 'Aller à {id}',
  importedFrom: 'Importée depuis {id}',
  emptyTitle: 'Chercher dans vos tâches',
  emptyBody: 'Trouvez tâches et projets, y compris les tâches partagées avec vous.',
  noResultsTitle: 'Aucun résultat pour « {q} »',
  noResultsBody: "Vérifiez l'orthographe ou essayez un autre mot.",
  resultsCount: '{n} résultats',
  resultsOne: '{n} résultat',
  recentQueryLabel: 'Chercher à nouveau {q}',
  recentTaskLabel: 'Ouvrir {title}',
  projectRowLabel: 'Projet {name}',
  filterTitle: 'Filtrer',
  sortTitle: 'Trier',
  sortBy: 'Trier par',
  sorts: { relevance: 'Pertinence', updated: 'Modifiées récemment', due: 'Échéance' },
  reset: 'Réinitialiser',
  done: 'OK',
  doneLabel: 'OK, fermer le filtre',
};
