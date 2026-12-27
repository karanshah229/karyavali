import type { Translation } from '@/i18n/catalog';

import type { PhotoStrings } from './photo-strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<PhotoStrings> = {
  row: 'Photo requise',
  hint: 'La personne qui termine ajoute une nouvelle photo',
  on: 'Oui',
  waiting: 'En attente de la photo',
  mine: "Votre photo est en cours d'envoi. Elle reste enregistrée sur ce téléphone jusque-là.",
  elsewhere:
    "Votre photo n'est pas encore arrivée. Si le téléphone utilisé ne l'a plus, ajoutez-en une nouvelle.",
  newPhoto: 'Ajouter une nouvelle photo',
  failed: "Votre photo n'a pas été envoyée.",
  tryAgain: 'Réessayer',
  others: '{names} a terminé. La photo arrive.',
  photos: 'Photos de la tâche terminée',
  photo: 'Photo de {name}',
  sheet: {
    title: 'Ajoutez une photo pour terminer',
    note: 'La tâche est terminée dès que votre photo est arrivée.',
    noteApprover: "L'approbation est demandée dès que votre photo est arrivée.",
    take: 'Prendre une photo',
    choose: 'Choisir une photo',
    without: 'Terminer sans photo',
  },
  preparing: 'Préparation de votre photo…',
  notPrepared: "Votre photo n'a pas pu être préparée, la tâche n'est donc pas terminée. Réessayez.",
  sent: "Photo en cours d'envoi. La tâche est terminée dès son arrivée.",
  sentPart: "Photo en cours d'envoi. Votre partie est terminée dès son arrivée.",
  sentApprover: "Photo en cours d'envoi. L'approbation est demandée dès son arrivée.",
  theirs: 'Chaque personne assignée termine avec sa propre photo.',
  none: {
    title: 'Pas encore de photo',
    body: 'Terminer quand même ?',
    line: "Il n'y a pas encore de photo.",
    confirm: 'Terminer',
    cancel: 'Annuler',
  },
};
