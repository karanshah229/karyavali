import type { Translation } from '@/i18n/catalog';

import type { ApprovalStrings } from './approval-strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<ApprovalStrings> = {
  row: 'Approbation',
  rowLabel: 'Approbation : {value}',
  none: 'Sans approbation',
  you: 'Vous',
  fromProject: '{name} · du projet',
  same: 'Comme le projet',
  sameDetail: 'Actuellement : {name}',
  people: 'Personnes',
  cant: "{name} ne peut pas approuver ici. C'est {owner} qui le fait.",
  cantYou: "{name} ne peut pas approuver ici. C'est à vous.",
  cantDetail: 'Ne peut pas encore approuver. Le propriétaire le fait en attendant.',
  help: 'Seule cette personne peut marquer la tâche comme terminée. Les autres le demandent en finissant leur part.',
  projectHelp:
    'Seule cette personne peut marquer les tâches de ce projet comme terminées. Cela vaut tout de suite pour toutes les tâches ouvertes. Une tâche peut avoir sa propre personne.',
  waiting: "En attente d'approbation",
  asked: "L'approbation a été demandée à {name}.",
  askYou: 'Fini par {names}. Est-ce terminé ?',
  askYouPlain: 'Le travail est fini. Est-ce terminé ?',
  approve: 'Approuver',
  sendBack: 'Renvoyer',
  sentBack: '{name} a renvoyé cette tâche',
  sentBackYou: 'Vous avez renvoyé cette tâche',
  waits: "En attente de l'approbation de {name}.",
  only: 'Seul·e {name} peut marquer cette tâche comme terminée.',
  sheet: {
    title: 'Que reste-t-il à faire ?',
    placeholder: 'Facultatif',
    note: 'La tâche est rouverte et les personnes qui avaient fini sont prévenues.',
    confirm: 'Renvoyer',
  },
  remove: {
    title: "Retirer l'approbation ?",
    task: 'Cette tâche attend une approbation. Elle sera marquée comme terminée.',
    one: '{n} tâche attend une approbation. Elle sera marquée comme terminée.',
    other: '{n} tâches attendent une approbation. Elles seront marquées comme terminées.',
    confirm: 'Retirer',
    cancel: 'Annuler',
  },
};
