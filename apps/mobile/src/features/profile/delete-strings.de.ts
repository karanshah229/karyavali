import type { Translation } from '@/i18n/catalog';

import type { DeleteAccountStrings } from './delete-strings';

export const de: Translation<DeleteAccountStrings> = {
  row: 'Konto löschen',
  title: 'Konto löschen',
  offline: 'Verbinde dich mit dem Internet, um dein Konto zu löschen.',
  warningTitle: 'Das kann nicht rückgängig gemacht werden',
  warningBody:
    'Dein Profil, deine Nummer und deine privaten Listen werden gelöscht, ebenso die Projekte unten. Du wirst abgemeldet.',
  checking: 'Deine Projekte werden geprüft…',
  checkFailed: 'Deine Projekte konnten nicht geprüft werden.',
  tryAgain: 'Erneut versuchen',
  deleted: 'Gelöscht, mit ihren Aufgaben',
  deletedFooter: 'Dein Projekt Personal und Projekte, denen sonst niemand beigetreten ist.',
  newOwner: 'Neuer Inhaber',
  newOwnerFooter: 'Diese Person wird Inhaber des Projekts, dann verlässt du es.',
  leave: 'Du verlässt',
  leaveFooter: 'Diese Projekte und ihre Aufgaben bleiben bei ihren Mitgliedern.',
  stays: 'Was bleibt',
  staysBody:
    'Aufgaben, Kommentare und Zeiten, die du in geteilten Projekten hinzugefügt hast, bleiben. Andere sehen sie unter „Jemand“.',
  unassignedOne: 'Du wirst von 1 Aufgabe entfernt.',
  unassigned: 'Du wirst von {n} Aufgaben entfernt.',
  export: 'Exportiere zuerst deine Daten',
  continue: 'Weiter',
  confirmTitle: 'Dein Konto löschen?',
  confirmBody: 'Dein Konto und die Daten oben werden endgültig gelöscht.',
  typePrompt: 'Gib zur Bestätigung {word} ein.',
  word: 'LÖSCHEN',
  inputLabel: 'Gib zur Bestätigung {word} ein',
  cancel: 'Abbrechen',
  confirm: 'Konto löschen',
  deleting: 'Wird gelöscht…',
  failed: 'Dein Konto konnte nicht gelöscht werden. Versuche es erneut.',
  partial: 'Einige deiner Daten konnten noch nicht gelöscht werden. Versuche es erneut.',
  done: 'Dein Konto wurde gelöscht.',
};
