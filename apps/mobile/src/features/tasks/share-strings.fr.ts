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
  shareSheet: 'Partager…',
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
};
