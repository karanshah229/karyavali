import type { Translation } from '@/i18n/catalog';

import type { BulkStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<BulkStrings> = {
  select: 'Auswählen',
  selectHint: 'Aufgaben auswählen und gemeinsam ändern',
  stop: 'Auswahl beenden',
  selected: '{n} ausgewählt',
  selectAll: 'Alle auswählen',
  selectAllN: 'Alle {n} auswählen',
  selectAllIn: 'Alle in {group} auswählen',
  selectAllShown: 'Alle {n} angezeigten auswählen',
  filtered: 'Gefiltert',
  filteredN: 'Gefiltert · {n}',
  filteredOf: 'Gefiltert · {n} von {m} Aufgaben',
  more: 'Mehr',
  moreLabel: 'Weitere Aktionen',
  complete: 'Erledigen',
  reopen: 'Wieder öffnen',
  changeStatus: 'Status ändern',
  oneProject: 'Um den Status zu ändern, wähle nur Aufgaben aus einem Projekt aus.',
  rowHint: 'Doppeltippen, um auszuwählen oder abzuwählen.',
  ask: {
    status: '{n} von {m} Aufgaben ändern?',
    complete: '{n} von {m} Aufgaben erledigen?',
    reopen: '{n} von {m} Aufgaben wieder öffnen?',
    statusAll: '{n} Aufgaben ändern?',
    completeAll: '{n} Aufgaben erledigen?',
    statusAllOne: '1 Aufgabe ändern?',
    completeAllOne: '1 Aufgabe erledigen?',
    statusConfirm: 'Ändern',
    cancel: 'Abbrechen',
  },
  same: 'Bei {n} ist nichts zu ändern.',
  sameOne: 'Bei 1 ist nichts zu ändern.',
  skip: {
    view_only: '{n} werden übersprungen: Du kannst sie nur ansehen.',
    view_onlyOne: '1 wird übersprungen: Du kannst sie nur ansehen.',
    archived: '{n} werden übersprungen: Sie sind archiviert.',
    archivedOne: '1 wird übersprungen: Sie ist archiviert.',
    linked_task:
      '{n} werden übersprungen: Es sind verknüpfte Aufgaben, sie folgen ihren Originalen.',
    linked_taskOne:
      '1 wird übersprungen: Es ist eine verknüpfte Aufgabe, sie folgt ihrem Original.',
    project_archived: '{n} werden übersprungen: Ihr Projekt ist archiviert.',
    project_archivedOne: '1 wird übersprungen: Ihr Projekt ist archiviert.',
    not_your_part: '{n} werden übersprungen: Andere müssen sie erledigen.',
    not_your_partOne: '1 wird übersprungen: Andere müssen sie erledigen.',
  },
  blocked: '{n} sind durch unerledigte Aufgaben blockiert.',
  blockedOne: '1 ist durch eine unerledigte Aufgabe blockiert.',
  forEveryone:
    'Bei {n} haben andere ihren Teil noch nicht erledigt. Sie werden damit für alle erledigt.',
  forEveryoneOne:
    'Bei 1 haben andere ihren Teil noch nicht erledigt. Sie wird damit für alle erledigt.',
  result: {
    saving: '{done} von {n} Aufgaben gespeichert',
    changed: '{n} Aufgaben geändert',
    changedOne: '1 Aufgabe geändert',
    skipped: '{n} übersprungen',
    failed: '{n} konnten nicht geändert werden.',
    failedOne: '1 konnte nicht geändert werden.',
    tryAgain: 'Erneut versuchen',
  },
  list: {
    title: 'Aufgaben',
    empty: 'Diese Liste ist nicht mehr verfügbar',
    emptyBody: 'Öffne das Projekt, um seine Aufgaben zu sehen.',
  },
};
