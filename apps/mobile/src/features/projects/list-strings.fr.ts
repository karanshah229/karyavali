import type { Translation } from '@/i18n/catalog';

import type { ProjectListStrings } from './list-strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<ProjectListStrings> = {
  searchPlaceholder: 'Rechercher des projets',
  searchLabel: 'Rechercher des projets',
  filterTitle: 'Filtrer',
  sortTitle: 'Trier',
  members: 'Membres',
  kinds: { shared: 'Partagés', solo: 'Moi seul' },
  tasks: 'Tâches',
  due: {
    overdue: 'Avec tâches en retard',
    today: 'Avec tâches pour aujourd’hui',
    this_week: 'Avec tâches cette semaine',
  },
  mine: 'Avec tâches pour moi',
  sortBy: 'Trier par',
  sorts: { default: 'Par défaut', name: 'Nom', updated: 'Mis à jour récemment' },
  reset: 'Réinitialiser',
  saveFilter: 'Enregistrer le filtre…',
  showNone: 'Aucun projet',
  showOne: 'Afficher {n} projet',
  show: 'Afficher {n} projets',
  done: 'Terminé',
  noMatchTitle: 'Aucun projet trouvé',
  noMatchBody: 'Essayez un autre mot ou effacez les filtres.',
  clearFilters: 'Effacer les filtres',
  sortedBy: 'Trié par',
  defaultName: 'Ma vue',
};
