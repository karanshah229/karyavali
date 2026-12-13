import type { Translation } from '@/i18n/catalog';

import type { ShareStrings } from './share-strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<ShareStrings> = {
  button: 'Teilen',
  title: 'Über WhatsApp teilen',
  cancel: 'Abbrechen',
  sendTo: 'Senden an',
  withoutPerson: 'Ohne Person senden',
  copy: 'Nachricht kopieren',
  copied: 'Kopiert',
  sendMany: 'An {n} Personen senden',
  sendOne: 'An {name} senden',
  chooseSomeone: 'Person auswählen',
  chooseChat: 'Chat in WhatsApp auswählen',
  shareSheet: 'Teilen…',
  showFull: 'Ganze Nachricht zeigen',
  noPhone: 'Keine Telefonnummer',
  dormant: 'Noch nicht bei Karyavali · Bekommt den Installationslink',
  next: 'Weiter: {name}',
  openWhatsApp: 'WhatsApp öffnen',
  skip: 'Überspringen',
  progress: '{n} von {m} gesendet',
  sharedWith: 'Geteilt mit {names}',
  done: 'Fertig',
  and: '{a} und {b}',
  listMore: '{list} und {last}',
  rowLabel: '{name}, {state}',
  selected: 'ausgewählt',
  notSelected: 'nicht ausgewählt',
  message: {
    greeting: 'Hallo {name},',
    project: 'Projekt: {name}',
    due: 'Fällig: {date}',
    priority: 'Priorität: {level}',
    status: 'Status: {name}',
    alsoAssigned: 'Auch zuständig: {names}',
    blockedBy: 'Blockiert durch: {names}',
    openInApp: 'In Karyavali öffnen: {appLink}',
    install: 'Hol dir Karyavali und melde dich mit dieser Nummer an, um sie zu sehen: {appLink}',
  },
};
