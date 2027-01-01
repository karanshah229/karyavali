import type { Translation } from '@/i18n/catalog';

import type { MediaEditStrings } from './strings';

export const de: Translation<MediaEditStrings> = {
  title: 'Foto',
  counter: '{n} von {m}',
  close: 'Schließen',
  undo: 'Rückgängig',
  redo: 'Wiederholen',
  remove: 'Foto entfernen',
  tools: 'Werkzeuge',
  crop: 'Zuschneiden',
  gif: 'GIFs können nicht bearbeitet werden.',
  unreadable: 'Dieses Foto kann nicht angezeigt werden.',
  loading: 'Foto wird geladen',
  photo: 'Foto {n} von {m}',
  photoEdited: 'Foto {n} von {m}, bearbeitet',
  more: 'Weitere Fotos hinzufügen',
  add: 'Hinzufügen',
  addMany: '{n} hinzufügen',
  done: 'Fertig',
  rotate: 'Drehen',
  free: 'Frei',
  original: 'Original',
  square: 'Quadrat',
  frame: 'Zuschneiderahmen',
  sides: { left: 'Links', top: 'Oben', right: 'Rechts', bottom: 'Unten' },
  sideCut: '{side} {n} %',
  cutMore: {
    left: 'Links mehr abschneiden',
    top: 'Oben mehr abschneiden',
    right: 'Rechts mehr abschneiden',
    bottom: 'Unten mehr abschneiden',
  },
  cutLess: {
    left: 'Links weniger abschneiden',
    top: 'Oben weniger abschneiden',
    right: 'Rechts weniger abschneiden',
    bottom: 'Unten weniger abschneiden',
  },
  discard: {
    title: 'Änderungen verwerfen?',
    body: 'Es wird nichts hinzugefügt.',
    confirm: 'Verwerfen',
    cancel: 'Weiter bearbeiten',
  },
  removeEdited: {
    title: 'Dieses Foto entfernen?',
    body: 'Deine Änderungen daran gehen verloren.',
    confirm: 'Entfernen',
    cancel: 'Abbrechen',
  },
};
