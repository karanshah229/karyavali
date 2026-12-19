import type { Translation } from '@/i18n/catalog';

import type { MyTasksStrings } from './strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<MyTasksStrings> = {
  title: 'Mes tâches',
  sections: {
    pinned: 'Épinglées',
    overdue: 'En retard',
    today: "Aujourd'hui",
    upcoming: 'À venir',
    noDate: 'Sans échéance',
  },
  sectionLabel: '{title}, {n} tâches',
  sectionLabelOne: '{title}, {n} tâche',
  completedToday: "Terminées aujourd'hui",
  waiting: 'En attente des autres',
  firstRunTitle: 'Ajoutez votre première tâche',
  firstRunBody: 'Les tâches que vous créez ou qui vous sont attribuées apparaissent ici.',
  firstRunButton: 'Ajouter une première tâche',
  allDoneTitle: 'Tout est fait',
  allDoneBody: 'Plus rien à faire. Profitez-en.',
  noneCreated: "Vous n'avez créé aucune tâche ouverte.",
  searchPlaceholder: 'Rechercher mes tâches',
  searchLabel: 'Rechercher dans Mes tâches',
  noMatchTitle: 'Aucune tâche trouvée',
  noMatchBody: 'Essayez un autre mot ou effacez la recherche.',
  completedTitle: 'Terminées',
  sectionExpandHint: 'Affiche les tâches',
  sectionCollapseHint: 'Masque les tâches',
  options: {
    show: 'Afficher',
    mine: 'Les miennes',
    created: 'Créées par moi',
    byDue: 'Par échéance',
    byProject: 'Par projet',
    due: 'Échéance',
    priority: 'Priorité',
    hideCompleted: 'Masquer les terminées',
  },
  row: {
    overdue: 'en retard',
    due: 'Échéance {date}',
    priority: 'Priorité {p}',
    tags: 'Tags {list}',
    pinned: 'Épinglée',
    subtasks: '{n} sur {m} éléments de la checklist faits',
    hint: 'Touchez deux fois pour ouvrir.',
    actions: { complete: 'Terminer', reopen: 'Rouvrir', open: 'Ouvrir' },
  },
  completedAnnouncement: 'Terminée',
  reopenedAnnouncement: 'Rouverte',
};
