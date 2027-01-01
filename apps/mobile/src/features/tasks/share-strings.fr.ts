import type { Translation } from '@/i18n/catalog';

import type { ShareStrings } from './share-strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<ShareStrings> = {
  button: 'Partager',
  title: 'Partager sur WhatsApp',
  cancel: 'Annuler',
  sendTo: 'Envoyer à',
  withoutPerson: 'Envoyer sans choisir de personne',
  copy: 'Copier le message',
  copied: 'Copié',
  sendMany: 'Envoyer à {n} personnes',
  sendOne: 'Envoyer à {name}',
  chooseSomeone: 'Choisissez une personne',
  chooseChat: 'Choisir une discussion WhatsApp',
  shareSheet: 'Partager',
  showFull: 'Voir le message complet',
  noPhone: 'Aucun numéro de téléphone',
  dormant: 'Pas encore sur Karyavali · Reçoit le lien d’installation',
  next: 'Suivant : {name}',
  openWhatsApp: 'Ouvrir WhatsApp',
  skip: 'Passer',
  progress: '{n} sur {m} envoyés',
  sharedWith: 'Partagé avec {names}',
  done: 'Terminé',
  and: '{a} et {b}',
  listMore: '{list} et {last}',
  rowLabel: '{name}, {state}',
  selected: 'sélectionné',
  notSelected: 'non sélectionné',
  /** KD-98: the template has the subtasks. */
  subtasksMissing:
    "Certaines sous-tâches n'ont pas pu être chargées et ne sont pas dans le message.",
  message: {
    greeting: 'Bonjour {name},',
    project: 'Projet : {name}',
    due: 'Échéance : {date}',
    priority: 'Priorité : {level}',
    status: 'Statut : {name}',
    alsoAssigned: 'Aussi attribuée à : {names}',
    blockedBy: 'Bloquée par : {names}',
    openInApp: 'Ouvrir dans Karyavali : {appLink}',
    install: 'Installez Karyavali et connectez-vous avec ce numéro pour la voir : {appLink}',
  },
  list: {
    tasks: '{n} tâches',
    tasksOne: '{n} tâche',
    messages: '{n} messages',
    messagesOne: '{n} message',
    split: 'Trop long pour un seul message WhatsApp : envoyé en messages numérotés.',
    shortened: 'Les titres très longs sont raccourcis.',
    continued: 'Une tâche très longue continue dans le message suivant.',
    simple: 'Liste simple',
    simpleHint: 'Titre, échéance et lien',
    nameRepeats:
      'Dans ce modèle, le nom et la tâche sont dans la même phrase : le nom revient donc à chaque tâche.',
    nobody:
      '{n} tâches ne sont attribuées à personne d’autre. Seul « Envoyer sans choisir de personne » les inclut.',
    nobodyOne:
      '{n} tâche n’est attribuée à personne d’autre. Seul « Envoyer sans choisir de personne » l’inclut.',
    nextPart: 'Suivant : {name}, message {part} sur {parts}',
    nextChat: 'Suivant : message {part} sur {parts}',
    forYou: '{n} tâches pour vous dans Karyavali',
    forYouOne: '{n} tâche pour vous dans Karyavali',
    anyone: '{n} tâches dans Karyavali',
    anyoneOne: '{n} tâche dans Karyavali',
    install: 'Installez Karyavali et connectez-vous avec ce numéro pour les voir : {appLink}',
  },
};
