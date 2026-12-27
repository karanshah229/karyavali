import type { Translation } from '@/i18n/catalog';

import type { PhotoStrings } from './photo-strings';

/** German. Missing keys fall back to English. */
export const de: Translation<PhotoStrings> = {
  row: 'Foto nötig',
  hint: 'Wer die Aufgabe erledigt, fügt ein neues Foto hinzu',
  on: 'Ja',
  waiting: 'Warten auf das Foto',
  mine: 'Dein Foto wird gesendet. Bis dahin ist es auf diesem Handy gespeichert.',
  elsewhere:
    'Dein Foto ist noch nicht angekommen. Wenn es auf dem Handy, mit dem du es gemacht hast, nicht mehr da ist, füge ein neues hinzu.',
  newPhoto: 'Neues Foto hinzufügen',
  failed: 'Dein Foto wurde nicht hochgeladen.',
  tryAgain: 'Erneut versuchen',
  others: 'Erledigt von {names}. Das Foto ist unterwegs.',
  photos: 'Fotos der erledigten Aufgabe',
  photo: 'Foto von {name}',
  sheet: {
    title: 'Zum Erledigen ein Foto hinzufügen',
    note: 'Die Aufgabe ist erledigt, sobald dein Foto angekommen ist.',
    noteApprover: 'Die Freigabe wird angefragt, sobald dein Foto angekommen ist.',
    take: 'Foto aufnehmen',
    choose: 'Foto auswählen',
    without: 'Ohne Foto erledigen',
  },
  preparing: 'Dein Foto wird vorbereitet…',
  notPrepared:
    'Dein Foto konnte nicht vorbereitet werden, deshalb ist die Aufgabe nicht erledigt. Versuche es noch einmal.',
  sent: 'Dein Foto wird gesendet. Danach ist die Aufgabe erledigt.',
  sentPart: 'Dein Foto wird gesendet. Danach ist dein Teil erledigt.',
  sentApprover: 'Dein Foto wird gesendet. Danach wird die Freigabe angefragt.',
  theirs: 'Alle Zugewiesenen erledigen das mit einem eigenen Foto.',
  none: {
    title: 'Noch kein Foto',
    body: 'Trotzdem erledigen?',
    line: 'Es gibt noch kein Foto.',
    confirm: 'Erledigen',
    cancel: 'Abbrechen',
  },
};
